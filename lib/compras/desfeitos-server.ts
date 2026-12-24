import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { RECEBIMENTO_DESFEITO } from "@/lib/compras/pedido";

/**
 * Os recebimentos DESFEITOS (compra sem nota alterada ou cancelada) que trouxeram estes produtos. A entrada deles continua
 * no razão, com a saída que a desfez; como preço pago, não vale: a compra não aconteceu daquele jeito.
 * A compra EXCLUÍDA leva o recebimento junto: sobra no razão a entrada e a saída de um documento que não existe mais.
 */
export async function recebimentosDesfeitos(empresaId: string, produtoIds: readonly string[], db: Prisma.TransactionClient | typeof prisma = prisma): Promise<string[]> {
  const ids = [...new Set(produtoIds)];
  if (!ids.length) return [];
  const [marcados, saidas] = await Promise.all([db.pedidoCompraRecebimento.findMany({
    where: { empresaId, observacao: RECEBIMENTO_DESFEITO, itens: { some: { produtoId: { in: ids } } } }, select: { id: true },
  }), db.movimentacaoEstoque.findMany({
    where: { empresaId, produtoId: { in: ids }, tipo: "SAIDA", origem: "COMPRA", refId: { not: null } }, distinct: ["refId"], select: { refId: true },
  })]);
  const refs = saidas.map((s) => s.refId!);
  const [recebimentos, notas] = refs.length ? await Promise.all([
    db.pedidoCompraRecebimento.findMany({ where: { empresaId, id: { in: refs } }, select: { id: true } }),
    db.notaCompra.findMany({ where: { empresaId, id: { in: refs } }, select: { id: true } }),
  ]) : [[], []];
  const existem = new Set([...recebimentos, ...notas].map((x) => x.id));
  return [...new Set([...marcados.map((r) => r.id), ...refs.filter((r) => !existem.has(r))])];
}
