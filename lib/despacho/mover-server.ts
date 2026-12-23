/**
 * MOVER UMA VISITA (dia, hora e/ou técnico): a regra única da Linha do tempo (arrastar a barra) e da lista de
 * Atividades (remarcar ou trocar o técnico de várias de uma vez, lib/despacho/regras). As travas:
 *  - "Ver só os próprios" (fora do escopo, a resposta do escopo);
 *  - OS concluída ou cancelada não move; só a visita AGENDADA move (a que já começou abre pela OS);
 *  - troca de técnico: competência no tipo de OS e técnico ativo (lib/atividade-tecnicos › resolverTecnicos);
 *  - conflito com outra visita marcada de quem executa no dia (409 com a lista; só move com `confirmarConflito`);
 *  - VO-44: a tela velha na Linha do tempo (`telaDaLinha`): outra pessoa já mudou o dia ou o técnico (409, `mudou`);
 *  - VO-45: conferir e gravar numa transação só, com a visita e o dia de cada executor travados.
 * Depois: a data prevista da OS, o push "OS reagendada", o histórico e o status (lib/os/reagendar-server).
 * Quem chama confere a permissão ("ordens › editar") e o painel do técnico antes.
 */
import type { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { ErroTecnicos, gravarTecnicos, resolverTecnicos } from "@/lib/atividade-tecnicos";
import { visitasDosTecnicosNoDia } from "@/lib/calendario/sugestao-server";
import { chaveDiaBR, instanteBR, partesBR } from "@/lib/fuso";
import { lerDia, limitesDoDia } from "@/lib/operacao/atividades-do-dia-server";
import { aposReagendarVisita } from "@/lib/os/reagendar-server";
import { MSG_JA_COMECOU, MSG_LINHA_MUDOU, MSG_OS_FECHADA, conflitosNoHorario, telaVelha, textoDoConflito, trocaDeTecnico } from "@/lib/linha-do-tempo/regras";
import { MSG_ATIVIDADE_MUDOU, MSG_NAO_E_DO_TECNICO, MSG_SEM_AGENDAMENTO, MSG_SEM_HORARIO } from "@/lib/despacho/regras";
import { rotuloDaOs } from "@/lib/os/rotulo";

export interface PedidoMover {
  atividadeId: string;
  /** "aaaa-mm-dd"; null = o dia em que já está */
  dia: string | null;
  /** "hh:mm"; null = a hora que já tem */
  hora: string | null;
  /** Troca de quem executa: `de` sai e `para` entra (de === para = sem troca) */
  troca?: { de: string | null; para: string };
  /** Na troca em lote, a visita sem `de` entre os técnicos é recusada (na Linha do tempo, `de` é a linha de origem) */
  exigirDe?: boolean;
  /** Veio da Linha do tempo, que só move dentro do dia: confere se a tela estava velha (VO-44) */
  telaDaLinha?: boolean;
  confirmarConflito?: boolean;
  /** Fim da frase do histórico: "na Linha do tempo", "pela lista de Atividades" */
  origem: string;
  /** A ação do histórico quando só o técnico mudou (padrão: "OS reagendada", como sempre foi na Linha do tempo) */
  acaoSoTroca?: string;
}

export interface VisitaMovida {
  osId: string; osNumero: string; atividadeId: string;
  dataAnterior: Date | null; quando: Date; trocouTecnico: boolean;
}

export type ResultadoMover =
  | { ok: true; visita: VisitaMovida }
  | { ok: false; status: number; erro: string; conflitos?: string[]; mudou?: true; resposta?: NextResponse };

const falha = (status: number, erro: string, extra: { conflitos?: string[]; mudou?: true; resposta?: NextResponse } = {}): ResultadoMover => ({ ok: false, status, erro, ...extra });

export async function moverAtividade(ctx: { empresaId: string; usuarioId: string }, p: PedidoMover): Promise<ResultadoMover> {
  const { empresaId, usuarioId } = ctx;
  const ativ = await prisma.atividadeOs.findFirst({
    where: { id: p.atividadeId, empresaId },
    select: {
      id: true, status: true, dataAgendada: true, semHorario: true, duracaoMin: true, tipoOsId: true, tecnicoId: true, equipeId: true,
      tecnicosEquipe: { select: { tecnicoId: true }, orderBy: { criadoEm: "asc" } },
      equipes: { select: { equipeId: true } },
      ordemServico: { select: { id: true, numero: true, status: true, previsaoConclusao: true } },
    },
  });
  if (!ativ) return falha(404, "Atividade não encontrada.");
  const os = ativ.ordemServico;
  const foraDoEscopo = await escopoBarra("ordem", os.id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return falha(foraDoEscopo.status, "Atividade não encontrada.", { resposta: foraDoEscopo });
  if (os.status === "CONCLUIDA" || os.status === "CANCELADA") return falha(422, MSG_OS_FECHADA);
  if (ativ.status !== "AGENDADA") return falha(422, MSG_JA_COMECOU);

  // O dia e a hora: os pedidos, ou os que a visita já tem
  const atual = ativ.dataAgendada ? partesBR(ativ.dataAgendada) : null;
  const dia = p.dia ? lerDia(p.dia) : ativ.dataAgendada ? chaveDiaBR(ativ.dataAgendada) : null;
  if (!dia) return falha(p.dia ? 400 : 422, p.dia ? "Data inválida." : MSG_SEM_AGENDAMENTO);
  let hh: number; let mm: number;
  if (p.hora) {
    [hh, mm] = p.hora.split(":").map(Number);
    if (hh > 23 || mm > 59) return falha(400, "Hora inválida.");
  } else if (atual && !ativ.semHorario) {
    hh = atual.hora; mm = atual.minuto;
  } else {
    return falha(422, MSG_SEM_HORARIO);
  }
  const hora = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;

  // Quem executa depois de mover: troca só quem saiu
  const atuais = [ativ.tecnicoId, ...ativ.tecnicosEquipe.map((t) => t.tecnicoId)].filter((x): x is string => !!x);
  const de = p.troca?.de ?? null;
  // VO-44: a tela de quem arrastou estava velha (outra pessoa mudou o dia ou o técnico da visita). Antes, o técnico novo
  // entrava junto com o que já estava lá e a resposta era "ok"
  if (p.telaDaLinha && telaVelha({ diaAtual: ativ.dataAgendada ? chaveDiaBR(ativ.dataAgendada) : null, executores: atuais }, { dia, de })) return falha(409, MSG_LINHA_MUDOU, { mudou: true });
  const para = p.troca?.para ?? null;
  const trocaTecnico = !!p.troca && de !== para;
  if (trocaTecnico && p.exigirDe && (!de || !atuais.includes(de))) return falha(422, MSG_NAO_E_DO_TECNICO);
  const nova = trocaTecnico && para ? trocaDeTecnico({ tecnicoIds: atuais, responsavelId: ativ.tecnicoId }, de, para) : { tecnicoIds: atuais, responsavelId: ativ.tecnicoId };
  let tecnicos: Awaited<ReturnType<typeof resolverTecnicos>> | null = null;
  if (trocaTecnico) {
    const equipeIds = ativ.equipes.map((e) => e.equipeId);
    try {
      tecnicos = await resolverTecnicos(empresaId, { tecnicoIds: nova.tecnicoIds, responsavelId: nova.responsavelId, equipeId: ativ.equipeId, equipeIds }, ativ.tipoOsId, {
        exigir: true, vinculosAtuais: { tecnicoIds: atuais, equipeId: ativ.equipeId, equipeIds },
      });
    } catch (e) {
      if (e instanceof ErroTecnicos) return falha(400, e.message);
      throw e;
    }
  }

  // Conflito: as outras visitas marcadas de quem vai executar, naquele dia
  const [a, m, d] = dia.split("-").map(Number);
  const quando = instanteBR(a, m - 1, d, hh, mm);
  const executores = tecnicos ? [tecnicos.responsavel, ...tecnicos.outros].filter((x): x is string => !!x) : nova.tecnicoIds;
  // VO-45: conferir e gravar numa transação só, com a visita e o dia de cada executor travados. Antes, dois gestores
  // pondo visitas no mesmo horário do mesmo técnico ao mesmo tempo passavam os dois pela conferência, sem aviso.
  const res = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM atividades_os WHERE id = ${ativ.id} FOR UPDATE`;
    for (const t of [...executores].sort()) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`agenda-dia:${t}:${dia}`}))`;
    // Com a visita travada: alguém mudou o técnico ou o dia entre a leitura e a trava?
    const agora = await tx.atividadeOs.findUnique({ where: { id: ativ.id }, select: { dataAgendada: true, tecnicoId: true, tecnicosEquipe: { select: { tecnicoId: true } } } });
    const deNovo = [agora?.tecnicoId, ...(agora?.tecnicosEquipe ?? []).map((t) => t.tecnicoId)].filter((x): x is string => !!x);
    if (!agora || [...deNovo].sort().join() !== [...atuais].sort().join() || agora.dataAgendada?.getTime() !== ativ.dataAgendada?.getTime()) return { mudou: true as const };
    const outras = await visitasDosTecnicosNoDia(tx, empresaId, executores, limitesDoDia(dia), ativ.id);
    const conflitos = conflitosNoHorario(
      outras.filter((o) => o.dataAgendada).map((o) => { const q = partesBR(o.dataAgendada!); return { id: o.id, inicioMin: q.hora * 60 + q.minuto, duracaoMin: o.duracaoMin, rotulo: rotuloDaOs(o.ordemServico.numero) }; }),
      hh * 60 + mm, ativ.duracaoMin,
    );
    if (conflitos.length && !p.confirmarConflito) return { conflitos };
    await tx.atividadeOs.update({ where: { id: ativ.id }, data: { dataAgendada: quando, semHorario: false } });
    const novos = tecnicos ? await gravarTecnicos(tx, ativ.id, tecnicos) : [];
    return { conflitos, novos, gravou: true as const };
  });
  if ("mudou" in res) return falha(409, p.telaDaLinha ? MSG_LINHA_MUDOU : MSG_ATIVIDADE_MUDOU, { mudou: true });
  const { conflitos } = res;
  if (!("gravou" in res)) {
    return falha(409, `Conflito de horário: ${conflitos.map(textoDoConflito).join(", ")}.`, { conflitos: conflitos.map(textoDoConflito) });
  }
  const { novos } = res;
  const nomes = trocaTecnico ? await prisma.tecnico.findMany({ where: { id: { in: [de, para].filter((x): x is string => !!x) }, empresaId }, select: { id: true, nome: true } }) : [];
  const nome = (id: string | null) => nomes.find((t) => t.id === id)?.nome ?? "sem técnico";
  const detalhes = `Movida para ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${a} às ${hora} ${p.origem}`
    + (trocaTecnico ? ` (de ${nome(de)} para ${nome(para)})` : "")
    + (conflitos.length ? `, com conflito confirmado: ${conflitos.map(textoDoConflito).join(", ")}` : "");
  const mudouHorario = ativ.semHorario || ativ.dataAgendada?.getTime() !== quando.getTime();
  const acao = trocaTecnico && !mudouHorario ? p.acaoSoTroca : undefined;
  await aposReagendarVisita({ empresaId, usuarioId, osId: os.id, atividadeId: ativ.id, dataAnterior: ativ.dataAgendada, previsaoAtual: os.previsaoConclusao, detalhes, novos, ...(acao && { acao }) });
  return { ok: true, visita: { osId: os.id, osNumero: os.numero, atividadeId: ativ.id, dataAnterior: ativ.dataAgendada, quando, trocouTecnico: trocaTecnico } };
}
