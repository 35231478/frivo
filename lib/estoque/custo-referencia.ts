/**
 * O custo de cada produto para FORMAR PREÇO: o custo médio do estoque; sem ele, o da última nota de compra; sem os dois,
 * o custo informado no cadastro. O cadastro do serviço, o kit, o custo e a margem do orçamento e o preço pelo custo usam
 * o mesmo número.
 * O custo lançado na OS, a margem dos relatórios e o valor do estoque seguem só o custo médio (lib/estoque/custo).
 *
 * Quem chama confere antes se a pessoa pode ver custo de compra (lib/estoque/custo-acesso).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { custosMedios } from "@/lib/estoque/custo";

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * O custo da última nota de compra de cada produto (por unidade do produto: valor unitário ÷ fator de conversão),
 * para o produto que ainda não tem entrada com custo no estoque. Só notas da empresa.
 */
export async function custosDeNota(empresaId: string, produtoIds: readonly string[], db: Db = prisma): Promise<Map<string, number>> {
  const ids = [...new Set(produtoIds)];
  const mapa = new Map<string, number>();
  if (!ids.length) return mapa;
  const itens = await db.notaCompraItem.findMany({
    where: { produtoId: { in: ids }, nota: { empresaId } },
    orderBy: [{ nota: { dataEmissao: "desc" } }, { criadoEm: "desc" }],
    select: { produtoId: true, valorUnitario: true, fatorConversao: true },
  });
  for (const it of itens) {
    if (!it.produtoId || mapa.has(it.produtoId)) continue;
    const fator = Number(it.fatorConversao) > 0 ? Number(it.fatorConversao) : 1;
    const custo = Number(it.valorUnitario) / fator;
    if (custo > 0) mapa.set(it.produtoId, custo);
  }
  return mapa;
}

/** O custo digitado no cadastro de cada produto, para quem ainda não tem compra nenhuma. Só produtos da empresa. */
export async function custosInformadosDe(empresaId: string, produtoIds: readonly string[], db: Db = prisma): Promise<Map<string, number>> {
  if (!produtoIds.length) return new Map();
  const ps = await db.produto.findMany({ where: { id: { in: [...produtoIds] }, empresaId, custoInformado: { gt: 0 } }, select: { id: true, custoInformado: true } });
  return new Map(ps.map((p) => [p.id, Number(p.custoInformado)]));
}

/** As três fontes do custo de um produto, na ordem em que valem: custo médio do estoque, última nota, custo informado */
export async function fontesDeCusto(empresaId: string, ids: readonly string[], db: Db = prisma) {
  const medios = await custosMedios(empresaId, [...ids], db);
  const semMedio = ids.filter((id) => !((medios.get(id) ?? 0) > 0));
  const notas = await custosDeNota(empresaId, semMedio, db);
  return { medios, notas, informados: await custosInformadosDe(empresaId, semMedio.filter((id) => !notas.has(id)), db) };
}

/** Um custo por produto, com a mesma ordem da formação de preço; produto sem nenhum custo não aparece */
export async function custosDeReferencia(empresaId: string, produtoIds: readonly string[], db: Db = prisma): Promise<Map<string, number>> {
  const { medios, notas, informados } = await fontesDeCusto(empresaId, [...new Set(produtoIds)], db);
  return new Map([...informados, ...notas, ...[...medios].filter(([, c]) => c > 0)]);
}
