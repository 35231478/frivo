import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

type Db = typeof prisma | Prisma.TransactionClient;

/**
 * A conta bancária padrão da empresa (ativa): vem marcada nas cobranças novas e é a conta de pagamento
 * das despesas novas, inclusive as que o Frivo cria sozinho (nota de compra, reembolso, veículo,
 * comissão, repetição). null = a empresa não escolheu uma.
 */
export async function contaPadraoDaEmpresa(empresaId: string, db: Db = prisma): Promise<string | null> {
  const c = await db.contaBancaria.findFirst({ where: { empresaId, ativo: true, padrao: true }, select: { id: true } });
  return c?.id ?? null;
}
