import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Lacunas de Compras e Estoque: a empresa BLOQUEIA a saída que deixaria o saldo negativo? (Configurações › Conferência e estoque ›
 * "Bloquear saída sem estoque"; padrão desligado). Vale para a separação de material da OS (a "venda" do Frivo: a peça
 * cobrada à parte sai do estoque pela OS) e para a saída manual. O técnico em campo nunca trava (decisão do Edione: o
 * material já está na mão dele); a devolução ao fornecedor também respeita a trava.
 */
export async function bloqueiaSaidaSemEstoque(empresaId: string, db: Prisma.TransactionClient | typeof prisma = prisma): Promise<boolean> {
  const c = await db.configuracao.findUnique({ where: { empresaId }, select: { bloquearEstoqueNegativo: true } });
  return c?.bloquearEstoqueNegativo ?? false;
}
