/**
 * DRE gerencial no servidor (lib/financeiro/grupos-dre.ts): os grupos próprios da DRE, só da empresa de quem chama.
 * As categorias que entram num grupo saem do grupo em que estavam (cada categoria fica em um só); apagar o grupo só
 * devolve as categorias ao grupo do plano (a chave limpa dre_grupo_id).
 */
import { prisma } from "@/lib/prisma";
import { ehSecaoDre, type SecaoDre } from "@/lib/financeiro/dre";
import type { Db } from "@/lib/financeiro/movimentos-server";
import { ErroPlano } from "@/lib/financeiro/plano-categorias-server";
import { MSG_GRUPOS_DRE, reordenar, type GrupoDreProprio } from "@/lib/financeiro/grupos-dre";
import { registrarTrilha } from "@/lib/auditoria/trilha-server";

export async function gruposDreDaEmpresa(empresaId: string, db: Db = prisma): Promise<GrupoDreProprio[]> {
  const linhas = await db.dreGrupo.findMany({ where: { empresaId }, select: { id: true, secao: true, nome: true, ordem: true }, orderBy: [{ ordem: "asc" }, { nome: "asc" }] });
  return linhas.filter((g) => ehSecaoDre(g.secao)).map((g) => ({ ...g, secao: g.secao as SecaoDre }));
}

async function conferirNome(empresaId: string, secao: SecaoDre, nome: string, exceto?: string) {
  const mesmos = await prisma.dreGrupo.findMany({ where: { empresaId, secao, ...(exceto ? { id: { not: exceto } } : {}) }, select: { nome: true } });
  if (mesmos.some((g) => g.nome.trim().toLocaleLowerCase("pt-BR") === nome.toLocaleLowerCase("pt-BR"))) throw new ErroPlano(MSG_GRUPOS_DRE.nomeRepetido, 409);
}

/** As categorias pedidas: todas da empresa e nenhuma é grupo do plano (senão, 400) */
async function conferirCategorias(empresaId: string, ids: readonly string[]): Promise<string[]> {
  const unicos = [...new Set(ids)];
  if (!unicos.length) return [];
  const achadas = await prisma.categoriaFinanceira.count({ where: { empresaId, id: { in: unicos }, grupo: false } });
  if (achadas !== unicos.length) throw new ErroPlano(MSG_GRUPOS_DRE.categoriaInvalida, 400);
  return unicos;
}

export async function criarGrupoDre(empresaId: string, d: { nome: string; secao: SecaoDre; categoriaIds: string[] }): Promise<{ id: string }> {
  await conferirNome(empresaId, d.secao, d.nome);
  const ids = await conferirCategorias(empresaId, d.categoriaIds);
  const ultimo = await prisma.dreGrupo.aggregate({ where: { empresaId, secao: d.secao }, _max: { ordem: true } });
  return prisma.$transaction(async (tx) => {
    const g = await tx.dreGrupo.create({ data: { empresaId, secao: d.secao, nome: d.nome, ordem: (ultimo._max.ordem ?? -1) + 1 }, select: { id: true } });
    if (ids.length) await tx.categoriaFinanceira.updateMany({ where: { empresaId, id: { in: ids } }, data: { dreGrupoId: g.id } });
    return g;
  });
}

export async function alterarGrupoDre(empresaId: string, id: string, d: { nome?: string; secao?: SecaoDre; categoriaIds?: string[]; mover?: "cima" | "baixo" }): Promise<void> {
  const atual = await prisma.dreGrupo.findFirst({ where: { id, empresaId }, select: { id: true, secao: true, nome: true } });
  if (!atual) throw new ErroPlano(MSG_GRUPOS_DRE.naoEncontrado, 404);
  const secao = (d.secao ?? atual.secao) as SecaoDre;
  if (d.nome !== undefined || d.secao !== undefined) await conferirNome(empresaId, secao, d.nome ?? atual.nome, id);
  const ids = d.categoriaIds ? await conferirCategorias(empresaId, d.categoriaIds) : null;
  // Trocar de linha: vai para o fim da linha nova
  const ordemNova = d.secao && d.secao !== atual.secao
    ? ((await prisma.dreGrupo.aggregate({ where: { empresaId, secao: d.secao }, _max: { ordem: true } }))._max.ordem ?? -1) + 1 : undefined;
  const movidos = d.mover ? reordenar(await gruposDreDaEmpresa(empresaId), id, d.mover) : [];
  await prisma.$transaction(async (tx) => {
    await tx.dreGrupo.updateMany({ where: { id, empresaId }, data: { ...(d.nome !== undefined ? { nome: d.nome } : {}), ...(d.secao ? { secao: d.secao } : {}), ...(ordemNova !== undefined ? { ordem: ordemNova } : {}) } });
    for (const m of movidos) await tx.dreGrupo.updateMany({ where: { id: m.id, empresaId }, data: { ordem: m.ordem } });
    if (ids) {
      await tx.categoriaFinanceira.updateMany({ where: { empresaId, dreGrupoId: id, id: { notIn: ids } }, data: { dreGrupoId: null } });
      if (ids.length) await tx.categoriaFinanceira.updateMany({ where: { empresaId, id: { in: ids } }, data: { dreGrupoId: id } });
    }
  });
}

export async function excluirGrupoDre(empresaId: string, id: string, usuarioId: string): Promise<void> {
  const era = await prisma.dreGrupo.findFirst({ where: { id, empresaId }, select: { nome: true } });
  const r = await prisma.$transaction(async (tx) => {
    await tx.categoriaFinanceira.updateMany({ where: { empresaId, dreGrupoId: id }, data: { dreGrupoId: null } });
    return tx.dreGrupo.deleteMany({ where: { id, empresaId } });
  });
  if (!r.count) throw new ErroPlano(MSG_GRUPOS_DRE.naoEncontrado, 404);
  await registrarTrilha({ empresaId, usuarioId, grupo: "CADASTRO_FINANCEIRO", acao: "Excluiu o grupo do DRE", nome: era?.nome });
}
