/**
 * DRE configurável no servidor (lib/financeiro/linhas-dre.ts): grava a linha da DRE de cada categoria ou grupo, só da
 * empresa de quem chama (id de outra empresa não muda nada). Null volta ao automático.
 */
import { prisma } from "@/lib/prisma";
import type { SecaoDre } from "@/lib/financeiro/dre";
import { pode, type Permissoes } from "@/lib/permissoes";
import { CADASTROS } from "@/lib/cadastros/registro";

/** Quem abre Linhas da DRE: quem edita o plano de categorias (a mesma porta da rota) */
export function podeConfigurarDre(u: { permissoes: Permissoes | null | undefined; role?: string }): boolean {
  const req = CADASTROS["categorias-financeiras"].permissoes.editar;
  return !req || req.some(([m, a]) => pode(u.permissoes, m, a, u.role));
}

export async function salvarLinhasDre(empresaId: string, itens: readonly { id: string; linhaDre: SecaoDre | null }[]): Promise<number> {
  const unicos = new Map(itens.map((i) => [i.id, i.linhaDre]));
  const feitos = await prisma.$transaction([...unicos].map(([id, linhaDre]) =>
    prisma.categoriaFinanceira.updateMany({ where: { id, empresaId }, data: { linhaDre } })));
  return feitos.reduce((s, r) => s + r.count, 0);
}
