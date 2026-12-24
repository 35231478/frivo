import { prisma } from "@/lib/prisma";
import { recalcularContaPagar } from "@/lib/financeiro-server";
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
    const c = await tx.contaPagar.findFirst({
      where: { id, empresaId },
      include: { notaCompra: { select: { status: true } }, recebimentoCompra: { select: { observacao: true } }, despesaCampo: { select: { id: true } }, eventos: { where: { tipo: "FOLHA" }, select: { id: true }, take: 1 }, _count: { select: { despesasReembolso: true, fechamentoLinhas: true } } },
    });
    if (!c) throw new ErroConta(404, "Registro não encontrado. Atualize a página.");
    const motivo = motivoNaoReabrirPagar({
      ...c, notaStatus: c.notaCompra?.status, compraDesfeita: c.recebimentoCompra?.observacao === RECEBIMENTO_DESFEITO, temDespesaCampo: !!c.despesaCampo || c._count.despesasReembolso > 0, temFechamento: c._count.fechamentoLinhas > 0, daFolha: c.eventos.length > 0,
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
 * Reabre a conta a receber lançada à mão e cancelada: volta a "A receber" (vencida, a situação sai da data). Com o boleto
 * já pago no banco, quem chama confere em seguida e a baixa entra sozinha (`boletoPago`).
 */
export async function reabrirContaReceber({ empresaId, id, usuarioId }: Quem): Promise<{ boletoPago: boolean }> {
  return prisma.$transaction((tx) => comMesAberto(tx, empresaId, { receber: { id } }, async () => {
    const c = await tx.contaReceber.findFirst({ where: { id, empresaId } });
    if (!c) throw new ErroConta(404, "Registro não encontrado. Atualize a página.");
    const motivo = motivoNaoReabrirReceber({ ...c, renegociacao: await ehRenegociacao(tx, c) });
    if (motivo) throw new ErroConta(409, motivo);
    const { count } = await tx.contaReceber.updateMany({
      where: { id, empresaId, status: "CANCELADO", excluidaEm: null },
      data: { status: "A_RECEBER", canceladaEm: null, motivoCancelamento: null },
    });
    if (!count) throw new ErroConta(409, MSG_MUDOU);
    await registrarEventoCR({ empresaId, contaReceberId: id, tipo: "DESCANCELADA", detalhe: c.motivoCancelamento && `Motivo do cancelamento: ${c.motivoCancelamento}`, usuarioId }, tx);
    return { boletoPago: !!c.boletoId && c.boletoStatus === "PAGO" };
  }));
}
