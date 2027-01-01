/** PREVISÃO DO PEDIDO DE COMPRA no fluxo de caixa (regra pura: lib/compras/movimento › previsaoDoPedido). */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { aplicarMedidas } from "@/lib/compras/item-medida-server";
import { chaveDiaCivil } from "@/lib/fuso";
import { custosLevados, previsaoDoPedido } from "@/lib/compras/movimento";
import { custosDe, itemComRecebido, recebimentosParaCustos } from "@/lib/compras/recebimento-calc";
import type { CompraPrevista } from "@/lib/financeiro/extrato";

/**
 * As parcelas previstas dos Pedidos de compra em aberto da empresa (até `ate`, "AAAA-MM-DD"). O pedido com conta a pagar
 * lançada à mão (pedidoCompraId) fica fora: a conta já está no fluxo.
 */
export async function previsoesDeCompra(empresaId: string, ate: string | null, db: Prisma.TransactionClient | typeof prisma = prisma): Promise<CompraPrevista[]> {
  const pedidos = await db.pedidoCompraInterno.findMany({
    where: { empresaId, movimento: "PEDIDO", gerarFinanceiro: true, status: { in: ["SOLICITADO", "COTANDO", "PARCIAL"] }, contasPagar: { none: { status: { not: "CANCELADO" } } } },
    select: {
      id: true, numero: true, status: true, movimento: true, gerarFinanceiro: true, parcelas: true, prazoNecessario: true, categoriaId: true, centroCustoId: true, contaBancariaId: true,
      frete: true, seguro: true, impostos: true, outrasDespesas: true, desconto: true, fornecedor: { select: { nome: true } },
      itens: { select: { id: true, quantidade: true, valorEstimado: true, vinculos: { select: { quantidade: true, valorUnitario: true } }, recebimentos: { select: { quantidade: true, quantidadeDevolvida: true, valorUnitario: true } } } },
      recebimentos: { select: { frete: true, seguro: true, impostos: true, outrasDespesas: true, desconto: true, itens: { select: { quantidade: true, quantidadeDevolvida: true, valorUnitario: true } } } },
    },
  });
  await aplicarMedidas(db, pedidos.flatMap((p) => p.itens));
  return pedidos.flatMap((p) => previsaoDoPedido({
    status: p.status, movimento: p.movimento, gerarFinanceiro: p.gerarFinanceiro, parcelas: p.parcelas, prazo: p.prazoNecessario ? chaveDiaCivil(p.prazoNecessario) : null,
    custos: custosDe(p), levados: custosLevados(recebimentosParaCustos(p.recebimentos)), itens: p.itens.map(itemComRecebido),
  }).filter((x) => !ate || x.vencimento <= ate).map((x) => ({
    pedidoId: p.id, numero: p.numero, fornecedor: p.fornecedor?.nome ?? "", dia: x.vencimento, valor: x.valor,
    categoriaId: p.categoriaId, centroCustoId: p.centroCustoId, contaBancariaId: p.contaBancariaId,
  })));
}
