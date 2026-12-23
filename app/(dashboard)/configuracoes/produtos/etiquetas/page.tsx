import { codigoDoProduto } from "@/lib/produtos/codigo";
import type { Metadata } from "next";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { prisma } from "@/lib/prisma";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { ean13DoGtin } from "@/lib/produtos/ean";
import { MAX_ETIQUETAS_PRODUTO } from "@/lib/produtos/etiqueta";
import { EtiquetasProdutoClient } from "./etiquetas-client";

export const metadata: Metadata = { title: "Etiquetas de produto" };

/**
 * Frente F (item 4): ETIQUETA DE PRODUTO (da linha ou do lote da lista de produtos). Nome, código, preço de venda,
 * unidade, local e o código de barras EAN-13 (quando o GTIN do produto confere). Quem vê a lista de produtos imprime.
 * Só produtos da empresa da sessão; a ordem é a da seleção.
 */
export default async function EtiquetasProdutoPage({ searchParams }: { searchParams: Promise<{ ids?: string }> }) {
  const session = await exigirSessao();
  const empresaId = session.user.empresaId;
  const ids = [...new Set((await searchParams).ids?.split(",").map((s) => s.trim()).filter(Boolean) ?? [])].slice(0, MAX_ETIQUETAS_PRODUTO);
  const [empresa, produtos] = await Promise.all([
    prisma.empresa.findUnique({ where: { id: empresaId }, select: { nome: true, nomeFantasia: true } }),
    ids.length
      ? prisma.produto.findMany({ where: { empresaId, id: { in: ids } }, select: { id: true, nome: true, codigo: true, sku: true, valorPadrao: true, unidade: true, gtin: true, localEstoque: true } })
      : Promise.resolve([]),
  ]);
  const ordem = new Map(ids.map((id, i) => [id, i]));
  const etiquetas = produtos
    .sort((a, b) => (ordem.get(a.id) ?? 0) - (ordem.get(b.id) ?? 0))
    .map((p) => ({
      id: p.id, nome: p.nome, codigo: codigoDoProduto(p), preco: p.valorPadrao == null ? null : Number(p.valorPadrao),
      unidade: p.unidade, local: p.localEstoque, gtin: p.gtin, ean13: ean13DoGtin(p.gtin),
    }));
  return <EtiquetasProdutoClient etiquetas={etiquetas} empresa={empresa?.nomeFantasia || empresa?.nome || ""} voltar={hrefSecaoConfig("produtos")} />;
}
