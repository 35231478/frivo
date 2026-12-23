import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { UNIDADES_PADRAO, chaveSigla } from "@/lib/estoque/unidades-medida";

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * As unidades nascem na primeira leitura: as padrão e as que os produtos da empresa já usam. Só cria o que falta e só
 * na primeira vez; a que a pessoa excluir depois não volta.
 */
export async function garantirUnidades(empresaId: string, db: Db = prisma): Promise<void> {
  if (await db.unidadeMedida.findFirst({ where: { empresaId }, select: { id: true } })) return;
  const usadas = await db.produto.findMany({ where: { empresaId }, distinct: ["unidade"], select: { unidade: true } });
  const chaves = new Set(UNIDADES_PADRAO.map((u) => u.sigla));
  const outras: { sigla: string; nome: string }[] = [];
  for (const { unidade } of usadas) {
    const k = chaveSigla(unidade ?? "");
    if (!k || chaves.has(k)) continue;
    chaves.add(k);
    outras.push({ sigla: unidade.trim(), nome: unidade.trim() });
  }
  await db.unidadeMedida.createMany({ data: [...UNIDADES_PADRAO, ...outras].map((u) => ({ sigla: u.sigla, nome: u.nome, empresaId })), skipDuplicates: true });
}

/** Quantos produtos usam a sigla, como unidade de estoque ou de uso */
export async function produtosComUnidade(empresaId: string, sigla: string, db: Db = prisma): Promise<number> {
  return db.produto.count({ where: { empresaId, OR: [{ unidade: { equals: sigla, mode: "insensitive" } }, { unidadeUso: { equals: sigla, mode: "insensitive" } }] } });
}
