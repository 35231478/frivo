import { temModulo } from "@/lib/modulos/servidor";
import { NextRequest, NextResponse } from "next/server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { fixarLimitesDaOs } from "@/lib/atendimento/prazo-server";
import { z } from "zod";
import { comEscopo, filtroOrdens } from "@/lib/escopo/proprios";
import { exigirPermissao } from "@/lib/permissoes-server";
import { bloqueioPainelTecnico } from "@/lib/tecnico/painel";
import { prisma } from "@/lib/prisma";
import { MSG_SOLICITACAO_TRATADA, SOLICITACAO_PENDENTE, ehOrigemSolicitacao } from "@/lib/solicitacoes";
import { ErroTecnicos, MSG_SEM_EXECUTOR, avisarTecnicosDaNova, lerDefinicao, lerVeiculo, resolverTecnicos, resolverVeiculo, tecnicosAoCriar } from "@/lib/atividade-tecnicos";
import { instanteBR } from "@/lib/fuso";
import { conflitosDosExecutores } from "@/lib/despacho/conflito-server";
import { travarDiaDosExecutores } from "@/lib/despacho/mover-server";
import { semRepetir, textosDosConflitos } from "@/lib/calendario/conflito-visivel-server";
import { reclassificacao } from "@/lib/portal/chamado-urgencia";
import { LABELS_PRIORIDADE } from "@/lib/utils";

type Params = { params: Promise<{ id: string }> };

const schema = z.object({
  dataHora: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Informe a data e a hora do atendimento."),
  descricao: z.string().trim().min(5, "Descrição muito curta."),
  prioridade: z.enum(["BAIXA", "NORMAL", "ALTA", "URGENTE", "CRITICO"]).default("NORMAL"),
  unidadeId: z.string().optional().nullable(),
  contratoId: z.string().optional().nullable(),
  equipamentoId: z.string().optional().nullable(),
  tecnicoId: z.string().optional().nullable(),
  tecnicoIds: z.array(z.string()).optional(),
  responsavelId: z.string().optional().nullable(),
  equipeId: z.string().optional().nullable(),
  veiculoId: z.string().optional().nullable(),
  observacoes: z.string().optional().nullable(),
  duracaoMin: z.number().int().min(1).max(100_000).optional().nullable(),
  // Portal rodada 2 (D): o tipo de OS do atendimento (o aceite na gaveta já vem com o sugerido pelo tipo do problema)
  tipoOsId: z.string().max(40).optional().nullable(),
  // As visitas no mesmo horário que a pessoa viu na tela (o encaixe é escolha dela); outra que apareceu depois barra o aceite
  conflitosVistos: z.array(z.string().max(40)).max(200).optional(),
});

/**
 * Aceita a solicitação do cliente: a MESMA OS (mantém nº e chamado) passa para
 * AGENDADA na data/hora escolhida, com uma atividade agendada — só a partir daí
 * ela aparece no calendário. O horário é conferido e gravado com o dia de quem executa travado (VO-45): dois chamados
 * aceitos ao mesmo tempo não ocupam a mesma hora do mesmo colaborador.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "editar");
  if (guard.erro) return guard.resposta;
  const barrado = bloqueioPainelTecnico(guard.session); // a caixa é do escritório: o app do técnico não a usa
  if (barrado) return barrado;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;

  const os = await prisma.ordemServico.findFirst({
    where: comEscopo({ id, empresaId }, filtroOrdens(session.user)), // "Ver só os próprios": a mesma lista da gaveta
    select: { id: true, status: true, origem: true, clienteId: true, equipamentoId: true, chamadoNumero: true, numero: true, urgenciaCliente: true, motivoUrgenciaCliente: true },
  });
  if (!os || !ehOrigemSolicitacao(os.origem)) return NextResponse.json({ erro: "Solicitação não encontrada. Atualize a página." }, { status: 404 });
  if (os.status !== SOLICITACAO_PENDENTE.status)
    return NextResponse.json({ erro: MSG_SOLICITACAO_TRATADA }, { status: 409 });

  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    const msg = Object.values(parsed.error.flatten().fieldErrors).flat()[0];
    return erroDeValidacao(parsed.error, msg ?? "Dados inválidos. Confira os campos e tente de novo.");
  }
  const d = parsed.data;
  const [y, mo, di, h, mi] = d.dataHora.split(/[-T:]/).map(Number);
  // A data/hora escolhida é de Brasília (o servidor roda em UTC: antes gravava 3 h antes)
  const quando = instanteBR(y, mo - 1, di, h, mi);
  if (Number.isNaN(quando.getTime())) return erroNoCampo("dataHora", "Data inválida. Confira o dia, o mês e o ano.");

  // Tudo precisa ser do mesmo cliente/empresa
  const unidadeId = d.unidadeId || null;
  if (unidadeId && !(await prisma.unidade.findFirst({ where: { id: unidadeId, clienteId: os.clienteId, empresaId }, select: { id: true } })))
    return erroNoCampo("unidadeId", "Endereço inválido para este cliente. Escolha outro.");
  const equipamentoId = d.equipamentoId || null;
  if (equipamentoId && !(await prisma.equipamento.findFirst({ where: { id: equipamentoId, empresaId, unidade: { clienteId: os.clienteId } }, select: { id: true } })))
    return erroNoCampo("equipamentoId", "Equipamento inválido para este cliente. Escolha outro.");
  // Loja de Módulos: com Contratos desligado o contrato escolhido é ignorado (o chamado vira OS do mesmo jeito)
  const contratoId = (await temModulo(empresaId, "contratos")) ? d.contratoId || null : null;
  if (contratoId && !(await prisma.contrato.findFirst({ where: { id: contratoId, empresaId, clienteId: os.clienteId }, select: { id: true } })))
    return erroNoCampo("contratoId", "Contrato inválido para este cliente. Escolha outro.");
  const tipoOsId = d.tipoOsId || null;
  if (tipoOsId && !(await prisma.tipoOs.findFirst({ where: { id: tipoOsId, empresaId, ativo: true }, select: { id: true } })))
    return erroNoCampo("tipoOsId", "Tipo de OS inválido. Escolha outro.");
  // Quem executa é obrigatório (equipe OU colaboradores); veículo puxado da equipe/colaborador ou escolhido
  const corpo = parsed.data as any;
  const def = lerDefinicao(corpo);
  if (!def) return erroNoCampo("execucao", MSG_SEM_EXECUTOR);
  let tecnicos: Awaited<ReturnType<typeof resolverTecnicos>>;
  let veiculoId: string | null;
  try {
    tecnicos = await resolverTecnicos(empresaId, def, null, { exigir: true });
    veiculoId = await resolverVeiculo(empresaId, lerVeiculo(corpo), tecnicos);
  } catch (e) { if (e instanceof ErroTecnicos) return erroNoCampo("execucao", e.message); throw e; }

  const executores = [tecnicos.responsavel, ...tecnicos.outros].filter((x): x is string => !!x);
  // Troca de status condicional: se outra pessoa tratou no meio do caminho, não sobrescreve
  const feito = await prisma.$transaction(async (tx) => {
    await travarDiaDosExecutores(tx, executores, d.dataHora.slice(0, 10));
    if (!(await tx.ordemServico.count({ where: { id, empresaId, ...SOLICITACAO_PENDENTE } }))) return { tratada: true as const };
    const conflitos = await conflitosDosExecutores(tx, empresaId, { executores, quando, duracaoMin: d.duracaoMin ?? null });
    if (conflitos.some((c) => !d.conflitosVistos?.includes(c.id))) return { conflitos };
    const r = await tx.ordemServico.updateMany({
      where: { id, empresaId, ...SOLICITACAO_PENDENTE },
      data: {
        status: "AGENDADA",
        descricao: d.descricao,
        prioridade: d.prioridade as any,
        unidadeId,
        contratoId,
        ...(tipoOsId && { tipoOsId }),
        equipamentoId: equipamentoId ?? os.equipamentoId,
        observacoes: d.observacoes || null,
        previsaoConclusao: quando,
        responsavelId: session.user!.id,
      },
    });
    if (r.count === 0) return { tratada: true as const };
    const atividade = await tx.atividadeOs.create({
      data: {
        empresaId, ordemServicoId: id, ...tecnicosAoCriar(tecnicos), veiculoId, dataAgendada: quando, duracaoMin: d.duracaoMin ?? null, status: "AGENDADA", tipoOsId,
        titulo: `Atendimento do chamado ${os.chamadoNumero ?? os.numero}`,
      },
    });
    // Contrato e prioridade ficaram definidos: fixa os limites do prazo de atendimento, contados
    // desde a hora em que o cliente abriu o chamado
    await fixarLimitesDaOs(tx, id);
    const equip = equipamentoId ?? os.equipamentoId;
    if (equip) await tx.atividadeEquipamento.create({ data: { atividadeId: atividade.id, equipamentoId: equip } });
    await tx.osHistorico.create({
      data: {
        ordemServicoId: id, usuarioId: session.user!.id, acao: "Solicitação aceita",
        detalhes: `AGUARDANDO_ATENDIMENTO → AGENDADA — atendimento em ${String(di).padStart(2, "0")}/${String(mo).padStart(2, "0")}/${y} às ${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}${conflitos.length ? ", com conflito de horário confirmado" : ""}`,
      },
    });
    // Rodada 2 (C): quem aceita pode reclassificar a urgência do cliente — fica no histórico, com quem mudou
    const mudou = reclassificacao({ urgenciaCliente: os.urgenciaCliente, motivo: os.motivoUrgenciaCliente, prioridadeFinal: d.prioridade, rotuloPrioridade: (p) => LABELS_PRIORIDADE[p] ?? p });
    if (mudou) await tx.osHistorico.create({ data: { ordemServicoId: id, usuarioId: session.user!.id, acao: "Urgência reclassificada", detalhes: mudou } });
    return { atividadeId: atividade.id };
  });
  if (feito.tratada) return NextResponse.json({ erro: MSG_SOLICITACAO_TRATADA }, { status: 409 });
  if (feito.conflitos) {
    const textos = semRepetir(await textosDosConflitos(empresaId, feito.conflitos));
    return NextResponse.json({ erro: `Conflito de horário: ${textos.join(", ")}.`, codigo: "CONFLITO", conflitos: textos, ids: feito.conflitos.map((c) => c.id) }, { status: 409 });
  }
  avisarTecnicosDaNova(feito.atividadeId, tecnicos);

  return NextResponse.json({ ok: true, id, numero: os.chamadoNumero ?? os.numero, data: `${y}-${String(mo).padStart(2, "0")}-${String(di).padStart(2, "0")}` });
}
