import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { recalcularContaPagar } from "@/lib/financeiro-server";
import { EVENTO_DESPESA_EXCLUIDA } from "@/lib/financeiro/despesa-excluida";
import { registrarEventoCP } from "@/lib/financeiro/conta-pagar-evento-server";
import { registrarEventoCR } from "@/lib/financeiro/conta-receber-server";
import { ehRenegociacao } from "@/lib/financeiro/renegociacao-server";
import { comMesAberto } from "@/lib/financeiro/mes-fechado-server";
import { ErroConta } from "@/lib/financeiro/parcelas-server";
import { RECEBIMENTO_DESFEITO } from "@/lib/compras/pedido";
import { motivoNaoReabrirPagar, motivoNaoReabrirReceber } from "@/lib/financeiro/reabrir";

type Quem = { empresaId: string; id: string; usuarioId: string | null };
const MSG_MUDOU = "A conta mudou. Atualize a tela e tente de novo.";

/** Reabre a conta a pagar cancelada: volta a Pendente ou Vencida, pela data */
export async function reabrirContaPagar({ empresaId, id, usuarioId }: Quem) {
  return prisma.$transaction((tx) => comMesAberto(tx, empresaId, { pagar: { id } }, async () => {
    // Trancada: o Excluir da mesma conta, no meio, não deixa a excluída voltar
    await tx.$queryRaw`SELECT id FROM contas_pagar WHERE id = ${id} AND empresa_id = ${empresaId} FOR UPDATE`;
    const c = await tx.contaPagar.findFirst({
      where: { id, empresaId },
      include: { notaCompra: { select: { status: true } }, recebimentoCompra: { select: { observacao: true } }, despesaCampo: { select: { id: true } }, eventos: { where: { tipo: { in: ["FOLHA", EVENTO_DESPESA_EXCLUIDA] } }, select: { tipo: true } }, _count: { select: { despesasReembolso: true, fechamentoLinhas: true } } },
    });
    if (!c) throw new ErroConta(404, "Registro não encontrado. Atualize a página.");
    const motivo = motivoNaoReabrirPagar({
      ...c, notaStatus: c.notaCompra?.status, compraDesfeita: c.recebimentoCompra?.observacao === RECEBIMENTO_DESFEITO, temDespesaCampo: !!c.despesaCampo || c._count.despesasReembolso > 0, temFechamento: c._count.fechamentoLinhas > 0, daFolha: c.eventos.some((e) => e.tipo === "FOLHA"),
      excluida: c.eventos.some((e) => e.tipo === EVENTO_DESPESA_EXCLUIDA),
    });
    if (motivo) throw new ErroConta(409, motivo);
    // Dois cliques: só o primeiro reabre
    const { count } = await tx.contaPagar.updateMany({ where: { id, empresaId, status: "CANCELADO" }, data: { status: "PENDENTE", motivoCancelamento: null } });
    if (!count) throw new ErroConta(409, MSG_MUDOU);
    await registrarEventoCP({ empresaId, contaPagarId: id, tipo: "DESCANCELADA", detalhe: c.motivoCancelamento && `Motivo do cancelamento: ${c.motivoCancelamento}`, usuarioId }, tx);
    return recalcularContaPagar(id, tx);
  }));
}

/**
 * A cobrança que a fatura ou o parcelamento ainda espera (37ª volta): cancelada sozinha, a fatura ficava sem conta onde
 * receber, e a única saída era cancelar a fatura inteira. Devolve a situação em que ela volta: sem nota, "Previsto".
 * null = a origem já não espera por ela (a fatura foi cancelada, ou outra cobrança tomou o lugar).
 */
async function situacaoPelaOrigem(tx: Prisma.TransactionClient, c: { valor: unknown; medicaoId: string | null; lancamentoId: string | null }) {
  const lanc = c.lancamentoId ? await tx.contaReceber.findUnique({
    where: { id: c.lancamentoId }, select: { status: true, excluidaEm: true, medicaoId: true, contratoId: true, orcamentoId: true, projetoId: true },
  }) : null;
  if (c.lancamentoId && (!lanc || lanc.status !== "PARCELADO" || lanc.excluidaEm)) return null;
  const medicaoId = lanc?.medicaoId ?? c.medicaoId;
  // Parcela de contrato, orçamento ou obra: volta pela origem dela
  if (!medicaoId) return lanc && !lanc.contratoId && !lanc.orcamentoId && !lanc.projetoId ? "A_RECEBER" as const : null;
  await tx.$queryRaw`SELECT id FROM medicoes WHERE id = ${medicaoId} FOR UPDATE`;
  const m = await tx.medicao.findUnique({ where: { id: medicaoId }, select: { status: true, valorLiquido: true, valorRetencoes: true } });
  if (!m || ["RASCUNHO", "AGUARDANDO_APROVACAO", "CANCELADA", "PAGO"].includes(m.status)) return null;
  if (!lanc) {
    // Com outra cobrança no lugar, reabrir cobraria duas vezes. A fatura única de vários contratos tem uma conta de cada
    const vivas = await tx.contaReceber.aggregate({ where: { medicaoId, status: { not: "CANCELADO" }, excluidaEm: null }, _sum: { valor: true } });
    const falta = Number(m.valorLiquido) - Number(m.valorRetencoes ?? 0) - Number(vivas._sum.valor ?? 0);
    if (Number(c.valor) > falta + 0.004) return null;
  }
  return ["NF_EMITIDA", "BOLETO_GERADO"].includes(m.status) ? "A_RECEBER" as const : "PREVISTO" as const;
}

/**
 * Reabre a conta a receber cancelada: a lançada à mão volta a "A receber" (vencida, a situação sai da data). Com o boleto
 * já pago no banco, quem chama confere em seguida e a baixa entra sozinha (`boletoPago`).
 */
export async function reabrirContaReceber({ empresaId, id, usuarioId }: Quem): Promise<{ boletoPago: boolean }> {
  return prisma.$transaction((tx) => comMesAberto(tx, empresaId, { receber: { id } }, async () => {
    const c = await tx.contaReceber.findFirst({ where: { id, empresaId } });
    if (!c) throw new ErroConta(404, "Registro não encontrado. Atualize a página.");
    const pelaOrigem = await situacaoPelaOrigem(tx, c);
    const motivo = motivoNaoReabrirReceber({ ...c, renegociacao: await ehRenegociacao(tx, c), origemDePe: !!pelaOrigem });
    if (motivo) throw new ErroConta(409, motivo);
    const { count } = await tx.contaReceber.updateMany({
      where: { id, empresaId, status: "CANCELADO", excluidaEm: null },
      data: { status: pelaOrigem ?? "A_RECEBER", canceladaEm: null, motivoCancelamento: null },
    });
    if (!count) throw new ErroConta(409, MSG_MUDOU);
    await registrarEventoCR({ empresaId, contaReceberId: id, tipo: "DESCANCELADA", detalhe: c.motivoCancelamento && `Motivo do cancelamento: ${c.motivoCancelamento}`, usuarioId }, tx);
    return { boletoPago: !!c.boletoId && c.boletoStatus === "PAGO" };
  }));
}
