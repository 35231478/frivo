import { prisma } from "@/lib/prisma";
import { PAIS_BRASIL } from "@/lib/listas/filtros";

/**
 * As opções de Cidade e País do Mais filtros: só as que a empresa usa, no cadastro ou num local ativo, sem repetir a grafia.
 * `recorte`: só dos cadastros que a pessoa vê (whereClientesDaAba).
 */
export async function lugaresDosClientes(empresaId: string, recorte: Record<string, unknown> = {}): Promise<{ cidades: string[]; paises: string[] }> {
  const comCidade = { empresaId, NOT: { cidade: null } };
  const [doCadastro, dosLocais, paises] = await Promise.all([
    prisma.cliente.findMany({ where: { AND: [comCidade, recorte] }, distinct: ["cidade"], select: { cidade: true } }),
    prisma.unidade.findMany({ where: { ...comCidade, ativo: true, cliente: recorte }, distinct: ["cidade"], select: { cidade: true } }),
    prisma.cliente.findMany({ where: { AND: [{ empresaId, tipoPessoa: "ESTRANGEIRA", NOT: { pais: null } }, recorte] }, distinct: ["pais"], select: { pais: true } }),
  ]);
  return { cidades: semRepetir([...doCadastro, ...dosLocais].map((x) => x.cidade)), paises: semRepetir([PAIS_BRASIL, ...paises.map((x) => x.pais)]) };
}

function semRepetir(nomes: (string | null)[]): string[] {
  const porChave = new Map<string, string>();
  for (const n of nomes) { const v = n?.trim(); if (v && !porChave.has(v.toLocaleLowerCase("pt-BR"))) porChave.set(v.toLocaleLowerCase("pt-BR"), v); }
  return [...porChave.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}
