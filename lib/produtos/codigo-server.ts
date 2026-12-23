import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { limparSku } from "@/lib/produtos/codigo";

/**
 * O Código (SKU) é de um produto só na empresa, sem diferença de maiúsculas. O número sequencial de outro produto que
 * aparece na tela por falta de SKU também conta: dois produtos com o mesmo código à vista confundem a busca e a etiqueta.
 * null = livre; senão, a frase do erro.
 */
export async function erroSkuRepetido(empresaId: string, sku: unknown, exceto?: string | null, db: Prisma.TransactionClient | typeof prisma = prisma): Promise<string | null> {
  const t = limparSku(sku);
  if (!t) return null;
  const numero = /^\d{1,9}$/.test(t) ? Number(t) : null;
  const dono = await db.produto.findFirst({
    where: {
      empresaId, ...(exceto && { id: { not: exceto } }),
      OR: [{ sku: { equals: t, mode: "insensitive" } }, ...(numero != null ? [{ sku: null, codigo: numero }] : [])],
    },
    select: { nome: true },
  });
  return dono ? `O código “${t}” já é do produto “${dono.nome}”.` : null;
}

/** Dois cadastros ao mesmo tempo com o mesmo código: o índice único do banco recusa o segundo */
export const colisaoDeSku = (e: unknown) =>
  e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" && /sku/i.test(JSON.stringify(e.meta ?? {}) + e.message);
