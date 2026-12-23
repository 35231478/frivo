import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { ErroTecnicos, gravarTecnicos, resolverTecnicos } from "@/lib/atividade-tecnicos";
import { visitasDosTecnicosNoDia } from "@/lib/calendario/sugestao-server";
import { chaveDiaBR, instanteBR, partesBR } from "@/lib/fuso";
import { lerDia, limitesDoDia } from "@/lib/operacao/atividades-do-dia-server";
import { aposReagendarVisita } from "@/lib/os/reagendar-server";
import { MSG_JA_COMECOU, MSG_LINHA_MUDOU, MSG_OS_FECHADA, MSG_SEM_TECNICO, conflitosNoHorario, telaVelha, textoDoConflito, trocaDeTecnico } from "@/lib/linha-do-tempo/regras";
import { rotuloDaOs } from "@/lib/os/rotulo";

const corpoSchema = z.object({
  atividadeId: z.string().min(1),
  /** O técnico da linha de onde a barra saiu (null = linha "Sem técnico") */
  de: z.string().min(1).nullable(),
  /** O técnico da linha onde ela caiu */
  para: z.string().min(1).nullable(),
  dia: z.string(),
  hora: z.string().regex(/^\d{2}:\d{2}$/),
  /** A pessoa viu o conflito na confirmação e escolheu mover mesmo assim */
  confirmarConflito: z.boolean().optional(),
}).strict();

/**
 * LINHA DO TEMPO — arrastar a atividade para outro horário e/ou outro técnico (depois da confirmação na tela).
 *
 * As travas e regras são as da Agenda, reaproveitadas: "ordens › editar" (sem ela 403), o painel do técnico não
 * reagenda, "Ver só os próprios" (fora do escopo, 404), OS concluída ou cancelada não move (a mesma mensagem do
 * arrastar da Agenda), a COMPETÊNCIA do técnico no tipo de OS e técnico ativo (lib/atividade-tecnicos ›
 * resolverTecnicos, a mesma regra de quem edita a atividade) e o CONFLITO com outra visita marcada do técnico
 * (409 com a lista; só move com `confirmarConflito`). Depois: a data prevista da OS, o push "OS reagendada", o
 * histórico e o status — o mesmo helper do PATCH da Agenda (lib/os/reagendar-server).
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const bloqueio = bloqueioPainelTecnico(session);
  if (bloqueio) return bloqueio;
  const empresaId = session.user!.empresaId;
  const usuarioId = session.user!.id!;

  const lido = corpoSchema.safeParse(await req.json().catch(() => null));
  if (!lido.success) return NextResponse.json({ erro: "Dados inválidos." }, { status: 400 });
  const { atividadeId, de, para, hora, confirmarConflito } = lido.data;
  const dia = lerDia(lido.data.dia);
  const [hh, mm] = hora.split(":").map(Number);
  if (!dia) return NextResponse.json({ erro: "Data inválida." }, { status: 400 });
  if (hh > 23 || mm > 59) return NextResponse.json({ erro: "Hora inválida." }, { status: 400 });
  if (!para) return NextResponse.json({ erro: MSG_SEM_TECNICO }, { status: 400 });

  const ativ = await prisma.atividadeOs.findFirst({
    where: { id: atividadeId, empresaId },
    select: {
      id: true, status: true, dataAgendada: true, duracaoMin: true, tipoOsId: true, tecnicoId: true, equipeId: true,
      tecnicosEquipe: { select: { tecnicoId: true }, orderBy: { criadoEm: "asc" } },
      equipes: { select: { equipeId: true } },
      ordemServico: { select: { id: true, numero: true, status: true, previsaoConclusao: true } },
    },
  });
  if (!ativ) return NextResponse.json({ erro: "Atividade não encontrada." }, { status: 404 });
  const os = ativ.ordemServico;
  const foraDoEscopo = await escopoBarra("ordem", os.id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  if (os.status === "CONCLUIDA" || os.status === "CANCELADA") return NextResponse.json({ erro: MSG_OS_FECHADA }, { status: 422 });
  if (ativ.status !== "AGENDADA") return NextResponse.json({ erro: MSG_JA_COMECOU }, { status: 422 });

  // Quem executa depois de mover: troca só quem estava na linha de origem
  const atuais = [ativ.tecnicoId, ...ativ.tecnicosEquipe.map((t) => t.tecnicoId)].filter((x): x is string => !!x);
  // VO-44: a tela de quem arrastou estava velha (outra pessoa mudou o dia ou o técnico da visita). Antes, o técnico novo
  // entrava junto com o que já estava lá e a resposta era "ok"
  if (telaVelha({ diaAtual: ativ.dataAgendada ? chaveDiaBR(ativ.dataAgendada) : null, executores: atuais }, { dia, de })) {
    return NextResponse.json({ erro: MSG_LINHA_MUDOU, codigo: "MUDOU" }, { status: 409 });
  }
  const trocaTecnico = de !== para;
  const nova = trocaTecnico ? trocaDeTecnico({ tecnicoIds: atuais, responsavelId: ativ.tecnicoId }, de, para) : { tecnicoIds: atuais, responsavelId: ativ.tecnicoId };
  let tecnicos: Awaited<ReturnType<typeof resolverTecnicos>> | null = null;
  if (trocaTecnico) {
    const equipeIds = ativ.equipes.map((e) => e.equipeId);
    try {
      tecnicos = await resolverTecnicos(empresaId, { tecnicoIds: nova.tecnicoIds, responsavelId: nova.responsavelId, equipeId: ativ.equipeId, equipeIds }, ativ.tipoOsId, {
        exigir: true, vinculosAtuais: { tecnicoIds: atuais, equipeId: ativ.equipeId, equipeIds },
      });
    } catch (e) {
      if (e instanceof ErroTecnicos) return NextResponse.json({ erro: e.message }, { status: 400 });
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
      outras.filter((o) => o.dataAgendada).map((o) => { const p = partesBR(o.dataAgendada!); return { id: o.id, inicioMin: p.hora * 60 + p.minuto, duracaoMin: o.duracaoMin, rotulo: rotuloDaOs(o.ordemServico.numero) }; }),
      hh * 60 + mm, ativ.duracaoMin,
    );
    if (conflitos.length && !confirmarConflito) return { conflitos };
    await tx.atividadeOs.update({ where: { id: ativ.id }, data: { dataAgendada: quando, semHorario: false } });
    // Só quem entrou agora é avisado da escala
    const novos = tecnicos ? await gravarTecnicos(tx, ativ.id, tecnicos) : [];
    return { conflitos, novos, gravou: true as const };
  });
  if ("mudou" in res) return NextResponse.json({ erro: MSG_LINHA_MUDOU, codigo: "MUDOU" }, { status: 409 });
  const { conflitos } = res;
  if (!("gravou" in res)) {
    return NextResponse.json({ erro: `Conflito de horário: ${conflitos.map(textoDoConflito).join(", ")}.`, conflitos: conflitos.map(textoDoConflito) }, { status: 409 });
  }
  const { novos } = res;
  const nomes = trocaTecnico ? await prisma.tecnico.findMany({ where: { id: { in: [de, para].filter((x): x is string => !!x) }, empresaId }, select: { id: true, nome: true } }) : [];
  const nome = (id: string | null) => nomes.find((t) => t.id === id)?.nome ?? "sem técnico";
  const detalhes = `Movida para ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${a} às ${hora} na Linha do tempo`
    + (trocaTecnico ? ` (de ${nome(de)} para ${nome(para)})` : "")
    + (conflitos.length ? `, com conflito confirmado: ${conflitos.map(textoDoConflito).join(", ")}` : "");
  await aposReagendarVisita({ empresaId, usuarioId, osId: os.id, atividadeId: ativ.id, dataAnterior: ativ.dataAgendada, previsaoAtual: os.previsaoConclusao, detalhes, novos: res.novos });
  return NextResponse.json({ ok: true });
}
