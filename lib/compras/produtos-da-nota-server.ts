/** O produto do cadastro como a tela da nota de compra usa: o achado na busca e o sugerido para o item sem vínculo. */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { codigoDoProduto } from "@/lib/produtos/codigo";
import { custosMedios } from "@/lib/estoque/custo";
import { conversoesDe, SELECT_CONVERSOES } from "@/lib/produtos/conversao-compra-server";
import { produtoParecido } from "@/lib/compras/conciliacao";

export const SELECT_PRODUTO_DA_NOTA = {
  id: true, codigo: true, sku: true, nome: true, unidade: true, saldo: true, valorPadrao: true, margemVenda: true, ncm: true, cest: true, gtin: true,
  origemMercadoria: true, unidadeTributavel: true, conversoesCompra: SELECT_CONVERSOES,
} satisfies Prisma.ProdutoSelect;

/** Kit não se compra: o que entra são os produtos dele */
export const COMPRAVEL = { ativo: true, kit: { is: null } } satisfies Prisma.ProdutoWhereInput;

export async function paraConciliacao(empresaId: string, produtos: readonly Prisma.ProdutoGetPayload<{ select: typeof SELECT_PRODUTO_DA_NOTA }>[]) {
  const custos = await custosMedios(empresaId, produtos.map((p) => p.id));
  return produtos.map((p) => ({
    id: p.id, codigo: codigoDoProduto(p), nome: p.nome, unidade: p.unidade, saldo: Number(p.saldo),
    preco: p.valorPadrao == null ? null : Number(p.valorPadrao), margemVenda: p.margemVenda == null ? null : Number(p.margemVenda),
    custo: custos.get(p.id) ?? null, conversoes: conversoesDe(p),
    fiscal: { ncm: p.ncm, cest: p.cest, gtin: p.gtin, origemMercadoria: p.origemMercadoria, unidadeTributavel: p.unidadeTributavel },
  }));
}

/** Itens da nota ainda sem produto → o do cadastro que parece ser ele (item → produto). Só sugere: quem confirma é a pessoa */
export async function produtosParecidos(empresaId: string, itens: readonly { id: string; descricao: string; gtin: string | null }[]) {
  const saida = new Map<string, Awaited<ReturnType<typeof paraConciliacao>>[number]>();
  if (!itens.length) return saida;
  const cadastro = await prisma.produto.findMany({ where: { empresaId, ...COMPRAVEL }, select: { id: true, nome: true, gtin: true } });
  const achados = new Map(itens.flatMap((i) => { const p = produtoParecido(i, cadastro); return p ? [[i.id, p.id] as const] : []; }));
  if (!achados.size) return saida;
  const produtos = await prisma.produto.findMany({ where: { empresaId, id: { in: [...new Set(achados.values())] } }, select: SELECT_PRODUTO_DA_NOTA });
  const porId = new Map((await paraConciliacao(empresaId, produtos)).map((p) => [p.id, p]));
  for (const [itemId, produtoId] of achados) saida.set(itemId, porId.get(produtoId)!);
  return saida;
}
