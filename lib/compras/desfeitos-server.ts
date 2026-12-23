import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { RECEBIMENTO_DESFEITO } from "@/lib/compras/pedido";

/**
 * Os recebimentos DESFEITOS (compra sem nota alterada ou cancelada) que trouxeram estes produtos. A entrada deles continua
 * no razão, com a saída que a desfez; como preço pago, não vale: a compra não aconteceu daquele jeito.
 */
export async function recebimentosDesfeitos(empresaId: string, produtoIds: readonly string[], db: Prisma.TransactionClient | typeof prisma = prisma): Promise<string[]> {
  const ids = [...new Set(produtoIds)];
  if (!ids.length) return [];
  return (await db.pedidoCompraRecebimento.findMany({
    where: { empresaId, observacao: RECEBIMENTO_DESFEITO, itens: { some: { produtoId: { in: ids } } } }, select: { id: true },
  })).map((r) => r.id);
}
