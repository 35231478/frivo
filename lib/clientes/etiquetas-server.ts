import { prisma } from "@/lib/prisma";
import { etiquetasDaEmpresa } from "@/lib/clientes/etiquetas";

/**
 * As etiquetas que a empresa usa nos clientes (ativos e arquivados), para sugerir no campo e montar o filtro da lista.
 * Sem a coluna (SQL ainda não rodado), lista vazia: a tela segue sem etiquetas.
 */
export async function etiquetasEmUso(empresaId: string): Promise<string[]> {
  try {
    const linhas = await prisma.$queryRaw<{ etiqueta: string }[]>`
      SELECT DISTINCT unnest("etiquetas") AS etiqueta FROM "clientes" WHERE "empresa_id" = ${empresaId}`;
    return etiquetasDaEmpresa([linhas.map((l) => l.etiqueta)]);
  } catch {
    return [];
  }
}
