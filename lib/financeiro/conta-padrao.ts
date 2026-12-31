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

/**
 * A conta que já vem no Informar recebimento, no Informar pagamento e no adiantamento de salário: a padrão ou, sem padrão
 * escolhida, a única ativa da empresa. Só a tela sugere: o que o Frivo cria sozinho segue contaPadraoDaEmpresa.
 */
export async function contaSugeridaNaBaixa(empresaId: string, db: Db = prisma): Promise<string | null> {
  const ativas = await db.contaBancaria.findMany({ where: { empresaId, ativo: true }, select: { id: true, padrao: true, tipo: true } });
  const contas = ativas.filter((c) => c.tipo !== "CARTAO_CREDITO");
  return ativas.find((c) => c.padrao)?.id ?? (contas.length === 1 ? contas[0].id : null);
}
