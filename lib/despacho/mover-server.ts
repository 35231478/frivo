/**
 * MOVER UMA VISITA (dia, hora e/ou técnico): a regra única da Linha do tempo (arrastar a barra) e da lista de
 * Atividades (remarcar ou trocar o técnico de várias de uma vez, lib/despacho/regras). As travas:
 *  - "Ver só os próprios" (fora do escopo, a resposta do escopo);
 *  - OS concluída ou cancelada não move; só a visita AGENDADA move (a que já começou abre pela OS);
 *  - troca de técnico: competência no tipo de OS e técnico ativo (lib/atividade-tecnicos › resolverTecnicos);
 *  - tela velha (outra pessoa mudou o dia ou o técnico): 409 com o código MUDOU, sem gravar;
 *  - conflito com outra visita marcada de quem executa no dia (409 com a lista; só move com `confirmarConflito`).
 * Trocou o responsável: o veículo acompanha (lib/veiculos/sugerido-server › veiculoAcompanha); o escolhido à mão fica.
 * Depois: a data prevista da OS, o push "OS reagendada", o histórico e o status (lib/os/reagendar-server).
 * Quem chama confere a permissão ("ordens › editar") e o painel do técnico antes.
 */
import type { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { ErroTecnicos, gravarTecnicos, resolverTecnicos } from "@/lib/atividade-tecnicos";
import { visitasDosTecnicosNoDia } from "@/lib/calendario/sugestao-server";
import { chaveDiaBR, horaBR, instanteBR, partesBR } from "@/lib/fuso";
import { lerDia, limitesDoDia } from "@/lib/operacao/atividades-do-dia-server";
import { aposReagendarVisita } from "@/lib/os/reagendar-server";
import { MSG_JA_COMECOU, MSG_LINHA_MUDOU, MSG_OS_FECHADA, conflitosNoHorario, telaVelha, trocaDeTecnico } from "@/lib/linha-do-tempo/regras";
import { semRepetir, textosDosConflitos } from "@/lib/calendario/conflito-visivel-server";
import { MSG_NAO_E_DO_TECNICO, MSG_SEM_AGENDAMENTO, MSG_SEM_HORARIO, MSG_VISITA_MUDOU } from "@/lib/despacho/regras";
import { rotuloDaOs } from "@/lib/os/rotulo";
import { veiculoAcompanha, veiculoSugerido } from "@/lib/veiculos/sugerido-server";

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
  confirmarConflito?: boolean;
  /** D-65: a visita sem hora marcada muda de dia ou troca de técnico e segue sem hora (`hora: null`) */
  manterSemHora?: boolean;
  /** Linha do tempo: o dia e o `de` são o que estava na tela; se a visita já mudou, recusa (VO-44) */
  conferirTela?: boolean;
  /** O dia e a hora que a pessoa via ao escolher (hora null = sem horário): se outra já mudou, recusa em vez de desfazer */
  naTela?: { dia: string; hora: string | null };
  /** Fim da frase do histórico: "na Linha do tempo", "pela lista de Atividades" */
  origem: string;
  /** A ação do histórico quando só o técnico mudou (padrão: "OS reagendada", como sempre foi na Linha do tempo) */
  acaoSoTroca?: string;
  /** `false`: quem chama junta num aviso só as visitas de que o técnico saiu (a troca em lote) */
  avisarSaida?: boolean;
}

export interface VisitaMovida {
  osId: string; osNumero: string; atividadeId: string;
  dataAnterior: Date | null; quando: Date; trocouTecnico: boolean;
  /** Segue sem hora marcada: o e-mail ao cliente diz só o dia */
  semHora: boolean;
}

export type ResultadoMover =
  | { ok: true; visita: VisitaMovida }
  | { ok: false; status: number; erro: string; conflitos?: string[]; codigo?: string; resposta?: NextResponse };

/**
 * Trava a visita e o dia de cada executor na transação (VO-45): quem confere o choque de horário e quem grava é um por vez,
 * venha da Linha do tempo, da Agenda ou da lista de Atividades.
 */
export async function travarVisitaNoDia(tx: Prisma.TransactionClient, atividadeId: string, executores: readonly string[], dia: string) {
  await tx.$queryRaw`SELECT id FROM atividades_os WHERE id = ${atividadeId} FOR UPDATE`;
  await travarDiaDosExecutores(tx, executores, dia);
}

/** Só o dia de cada executor: a visita que ainda vai nascer (o aceite da solicitação) */
export async function travarDiaDosExecutores(tx: Prisma.TransactionClient, executores: readonly string[], dia: string) {
  for (const t of [...new Set(executores)].sort()) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`agenda-dia:${t}:${dia}`}))`;
}

/** A visita ainda está no dia e na hora que o cartão mostrava? */
export function mudouDaTela(v: { dataAgendada: Date | null; semHorario: boolean }, tela: { dia: string; hora: string | null }): boolean {
  if (!v.dataAgendada) return true;
  return chaveDiaBR(v.dataAgendada) !== tela.dia || (v.semHorario ? null : horaBR(v.dataAgendada)) !== tela.hora;
}

const falha = (status: number, erro: string, extra: { conflitos?: string[]; codigo?: string; resposta?: NextResponse } = {}): ResultadoMover => ({ ok: false, status, erro, ...extra });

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
  if (!ativ) return falha(404, "Atividade não encontrada. Atualize a página.");
  const os = ativ.ordemServico;
  const foraDoEscopo = await escopoBarra("ordem", os.id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return falha(foraDoEscopo.status, "Atividade não encontrada. Atualize a página.", { resposta: foraDoEscopo });
  if (os.status === "CONCLUIDA" || os.status === "CANCELADA") return falha(422, MSG_OS_FECHADA);
  if (ativ.status !== "AGENDADA") return falha(422, MSG_JA_COMECOU);

  // O dia e a hora: os pedidos, ou os que a visita já tem
  const atual = ativ.dataAgendada ? partesBR(ativ.dataAgendada) : null;
  const dia = p.dia ? lerDia(p.dia) : ativ.dataAgendada ? chaveDiaBR(ativ.dataAgendada) : null;
  if (!dia) return falha(p.dia ? 400 : 422, p.dia ? "Data inválida. Confira o dia, o mês e o ano." : MSG_SEM_AGENDAMENTO);
  let hh: number; let mm: number;
  // Só vale enquanto a visita está sem hora: se alguém marcou a hora nesse meio tempo, a hora marcada fica
  const semHora = !!p.manterSemHora && !p.hora && ativ.semHorario && !!atual;
  const mesmoDia = !!ativ.dataAgendada && dia === chaveDiaBR(ativ.dataAgendada);
  if (semHora) { hh = atual.hora; mm = atual.minuto; } else if (p.hora) {
    [hh, mm] = p.hora.split(":").map(Number);
    if (hh > 23 || mm > 59) return falha(400, "Hora inválida. Use o formato 00:00.");
  } else if (atual && !ativ.semHorario) {
    hh = atual.hora; mm = atual.minuto;
  } else {
    return falha(422, MSG_SEM_HORARIO);
  }
  const hora = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;

  // Quem executa depois de mover: troca só quem saiu
  const atuais = [ativ.tecnicoId, ...ativ.tecnicosEquipe.map((t) => t.tecnicoId)].filter((x): x is string => !!x);
  const de = p.troca?.de ?? null;
  const para = p.troca?.para ?? null;
  // VO-44: a tela de quem arrastou estava velha. Antes, o técnico novo entrava junto com o que já estava lá
  if (p.conferirTela && telaVelha({ diaAtual: ativ.dataAgendada ? chaveDiaBR(ativ.dataAgendada) : null, executores: atuais }, { dia, de })) {
    return falha(409, MSG_LINHA_MUDOU, { codigo: "MUDOU" });
  }
  if (p.naTela && mudouDaTela(ativ, p.naTela)) return falha(409, p.conferirTela ? MSG_LINHA_MUDOU : MSG_VISITA_MUDOU, { codigo: "MUDOU" });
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
  const quando = semHora && mesmoDia ? ativ.dataAgendada! : instanteBR(a, m - 1, d, hh, mm);
  const executores = tecnicos ? [tecnicos.responsavel, ...tecnicos.outros].filter((x): x is string => !!x) : nova.tecnicoIds;
  // VO-45: conferir e gravar numa transação só, com a visita e o dia de cada executor travados. Dois gestores pondo
  // visitas no mesmo horário do mesmo técnico ao mesmo tempo não passam os dois pela conferência
  const res = await prisma.$transaction(async (tx) => {
    await travarVisitaNoDia(tx, ativ.id, executores, dia);
    // Com a visita travada: alguém mudou o técnico ou o dia, ou o técnico começou, entre a leitura e a trava?
    const agora = await tx.atividadeOs.findUnique({ where: { id: ativ.id }, select: { status: true, dataAgendada: true, tecnicoId: true, equipeId: true, veiculoId: true, tecnicosEquipe: { select: { tecnicoId: true } } } });
    const deNovo = [agora?.tecnicoId, ...(agora?.tecnicosEquipe ?? []).map((t) => t.tecnicoId)].filter((x): x is string => !!x);
    if (!agora || agora.status !== "AGENDADA" || [...deNovo].sort().join() !== [...atuais].sort().join() || agora.dataAgendada?.getTime() !== ativ.dataAgendada?.getTime()) return { mudou: true as const };
    const outras = await visitasDosTecnicosNoDia(tx, empresaId, executores, limitesDoDia(dia), ativ.id);
    const conflitos = semHora ? [] : conflitosNoHorario(
      outras.filter((o) => o.dataAgendada).map((o) => { const q = partesBR(o.dataAgendada!); return { id: o.id, inicioMin: q.hora * 60 + q.minuto, duracaoMin: o.duracaoMin, rotulo: rotuloDaOs(o.ordemServico.numero) }; }),
      hh * 60 + mm, ativ.duracaoMin,
    );
    if (conflitos.length && !p.confirmarConflito) return { conflitos };
    if (!semHora || !mesmoDia) await tx.atividadeOs.update({ where: { id: ativ.id }, data: { dataAgendada: quando, semHorario: semHora } });
    const novos = tecnicos ? await gravarTecnicos(tx, ativ.id, tecnicos, { avisarSaida: p.avisarSaida }) : [];
    // Só a troca do responsável mexe no veículo: trocar quem acompanha deixa como está
    const veiculo = tecnicos && tecnicos.responsavel !== agora.tecnicoId
      ? await veiculoAcompanha(tx, empresaId, agora.veiculoId, { responsavel: agora.tecnicoId, equipeId: agora.equipeId }, await veiculoSugerido(tx, empresaId, tecnicos)) : null;
    if (veiculo) await tx.atividadeOs.update({ where: { id: ativ.id }, data: { veiculoId: veiculo.para } });
    return { conflitos, novos, veiculo, gravou: true as const };
  });
  if ("mudou" in res) return falha(409, p.conferirTela ? MSG_LINHA_MUDOU : MSG_VISITA_MUDOU, { codigo: "MUDOU" });
  const conflitos = semRepetir(await textosDosConflitos(empresaId, res.conflitos));
  if (!("gravou" in res)) return falha(409, `Conflito de horário: ${conflitos.join(", ")}.`, { conflitos });
  const nomes = trocaTecnico ? await prisma.tecnico.findMany({ where: { id: { in: [de, para].filter((x): x is string => !!x) }, empresaId }, select: { id: true, nome: true } }) : [];
  const nome = (id: string | null) => nomes.find((t) => t.id === id)?.nome ?? "sem técnico";
  const detalhes = `Movida para ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${a} ${semHora ? "sem hora marcada" : `às ${hora}`} ${p.origem}`
    + (trocaTecnico ? ` (de ${nome(de)} para ${nome(para)})` : "")
    + (conflitos.length ? `, com conflito confirmado: ${conflitos.join(", ")}` : "")
    + (res.veiculo ? `.${res.veiculo.frase}` : "");
  const mudouHorario = (ativ.semHorario && !semHora) || ativ.dataAgendada?.getTime() !== quando.getTime();
  const acao = trocaTecnico && !mudouHorario ? p.acaoSoTroca : undefined;
  await aposReagendarVisita({ empresaId, usuarioId, osId: os.id, atividadeId: ativ.id, dataAnterior: ativ.dataAgendada, previsaoAtual: os.previsaoConclusao, detalhes, novos: res.novos, ...(acao && { acao }), ...(res.veiculo && { mudancas: [res.veiculo.mudanca] }) });
  return { ok: true, visita: { osId: os.id, osNumero: os.numero, atividadeId: ativ.id, dataAnterior: ativ.dataAgendada, quando, trocouTecnico: trocaTecnico, semHora } };
}
