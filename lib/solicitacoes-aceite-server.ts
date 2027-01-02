/**
 * O ACEITE DESFEITO: a solicitação do cliente que foi aceita volta para pendente, com os campos de antes, e a visita que o
 * aceite criou fica cancelada (o registro continua na OS). Só enquanto a visita não começou e nada mais mudou na OS.
 * Quem aceita é a rota da tela (POST /api/solicitacoes/[id]/aceitar); aqui é só a volta, que grava tudo ou nada.
 */
import type { Prisma } from "@prisma/client";
import { devolverLimitesDaOs, SELECT_LIMITES_DA_OS } from "@/lib/atendimento/prazo-server";
import { prisma } from "@/lib/prisma";
import { agendarPush } from "@/lib/push/eventos";
import { notificarVisitaCancelada, retratoDasVisitas } from "@/lib/push/visita-cancelada";
import { ACAO_ACEITE_DESFEITO } from "@/lib/portal/linha-do-tempo";
import { SOLICITACAO_PENDENTE } from "@/lib/solicitacoes";

/** O que o aceite grava por cima: é o que a volta devolve */
const CAMPOS_DO_ACEITE = {
  prioridade: true, unidadeId: true, contratoId: true, tipoOsId: true, equipamentoId: true, previsaoConclusao: true, responsavelId: true,
  ...SELECT_LIMITES_DA_OS,
} satisfies Prisma.OrdemServicoSelect;
export type CamposDoAceite = Prisma.OrdemServicoGetPayload<{ select: typeof CAMPOS_DO_ACEITE }>;

/** Os campos da solicitação ainda pendente. null: não é mais uma pendente desta empresa */
export const camposAntesDoAceite = (empresaId: string, osId: string) =>
  prisma.ordemServico.findFirst({ where: { id: osId, empresaId, ...SOLICITACAO_PENDENTE }, select: CAMPOS_DO_ACEITE });

/** Como a OS ficou depois do aceite: o Desfazer compara, e não volta por cima do que outra pessoa mudou */
export const estadoDoAceite = (empresaId: string, osId: string) => prisma.ordemServico.findFirst({
  where: { id: osId, empresaId },
  select: {
    ...CAMPOS_DO_ACEITE, status: true, statusManual: true, descricao: true, observacoes: true,
    atividades: { select: { id: true, status: true, dataAgendada: true, tecnicoId: true, equipeId: true }, orderBy: { id: "asc" } },
  },
});

const VISITA_NO_ACEITE = (empresaId: string, osId: string, visitaId: string) => ({ id: visitaId, empresaId, ordemServicoId: osId }) satisfies Prisma.AtividadeOsWhereInput;
/** O técnico não saiu, não chegou e não iniciou */
const NAO_COMECOU = { status: "AGENDADA", iniciadaEm: null, avisosCliente: { none: {} } } satisfies Prisma.AtividadeOsWhereInput;

/** Por que a visita não deixa mais voltar. null: ainda não começou */
export async function visitaJaComecou(empresaId: string, osId: string, visitaId: string): Promise<string | null> {
  const v = await prisma.atividadeOs.findFirst({
    where: VISITA_NO_ACEITE(empresaId, osId, visitaId),
    select: { status: true, iniciadaEm: true, avisosCliente: { select: { evento: true } } },
  });
  if (!v || v.status === "CANCELADA") return null;
  if (v.status === "CONCLUIDA") return "A visita já foi concluída.";
  if (v.status !== "AGENDADA" || v.iniciadaEm) return "A visita já começou.";
  if (v.avisosCliente.some((a) => a.evento === "CHEGOU")) return "O técnico já chegou ao local.";
  return v.avisosCliente.length ? "O técnico já está a caminho." : null;
}

class Mudou extends Error {}

/** false: a visita começou ou a OS mudou; nada foi gravado */
export async function voltarParaPendente(o: { empresaId: string; usuarioId: string; osId: string; visitaId: string; antes: CamposDoAceite }): Promise<boolean> {
  const { empresaId, osId, visitaId, antes } = o;
  const retrato = await retratoDasVisitas(prisma, empresaId, { id: visitaId });
  try {
    await prisma.$transaction(async (tx) => {
      // A conferência vai na própria gravação: vale também para o técnico que começa neste instante
      const visita = await tx.atividadeOs.updateMany({ where: { ...VISITA_NO_ACEITE(empresaId, osId, visitaId), ...NAO_COMECOU }, data: { status: "CANCELADA" } });
      if (visita.count !== 1) throw new Mudou();
      const campos = await devolverLimitesDaOs(tx, osId, antes);
      const os = await tx.ordemServico.updateMany({
        where: { id: osId, empresaId, origem: SOLICITACAO_PENDENTE.origem, status: "AGENDADA", statusManual: false, atividades: { every: { status: "CANCELADA" } } },
        data: { ...campos, status: SOLICITACAO_PENDENTE.status },
      });
      if (os.count !== 1) throw new Mudou();
      await tx.osHistorico.create({
        data: { ordemServicoId: osId, usuarioId: o.usuarioId, acao: ACAO_ACEITE_DESFEITO, detalhes: "AGENDADA → AGUARDANDO_ATENDIMENTO. A visita foi cancelada." },
      });
    });
  } catch (e) {
    if (e instanceof Mudou) return false;
    throw e;
  }
  agendarPush(() => notificarVisitaCancelada(empresaId, retrato));
  return true;
}
