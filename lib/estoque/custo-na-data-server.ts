import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { custoNaData, type CustoNaData, type LancamentoDoCusto } from "@/lib/estoque/custo-na-data";

export const SELECT_LANCAMENTO = {
  id: true, produtoId: true, tipo: true, origem: true, data: true, criadoEm: true, quantidade: true, saldoApos: true, custoUnitario: true, refId: true,
} satisfies Prisma.MovimentacaoEstoqueSelect;
export const ORDEM_DO_RAZAO = [{ data: "asc" }, { criadoEm: "asc" }, { id: "asc" }] satisfies Prisma.MovimentacaoEstoqueOrderByWithRelationInput[];
type LinhaDoRazao = Prisma.MovimentacaoEstoqueGetPayload<{ select: typeof SELECT_LANCAMENTO }>;
export const lancamento = (m: LinhaDoRazao): LancamentoDoCusto =>
  ({ ...m, quantidade: Number(m.quantidade), saldoApos: Number(m.saldoApos), custoUnitario: m.custoUnitario === null ? null : Number(m.custoUnitario) });

/** O custo médio dos produtos em qualquer ponto do razão (lib/estoque/custo-na-data), numa consulta só */
export async function custosNaData(empresaId: string, produtoIds: readonly string[], db: Prisma.TransactionClient | typeof prisma = prisma): Promise<CustoNaData> {
  const ids = [...new Set(produtoIds)];
  if (!ids.length) return () => null;
  const movs = await db.movimentacaoEstoque.findMany({
    where: { empresaId, produtoId: { in: ids }, OR: [{ custoUnitario: { not: null } }, { tipo: { in: ["RESERVA", "DEVOLUCAO"] } }] },
    orderBy: ORDEM_DO_RAZAO, select: SELECT_LANCAMENTO,
  });
  return custoNaData(movs.map(lancamento));
}
