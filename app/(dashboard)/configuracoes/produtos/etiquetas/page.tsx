import { codigoDoProduto } from "@/lib/produtos/codigo";
import type { Metadata } from "next";
import { exigirSessao } from "@/lib/acesso/exigir-sessao";
import { prisma } from "@/lib/prisma";
import { hrefSecaoConfig } from "@/lib/navegacao/configuracoes";
import { ean13DoGtin } from "@/lib/produtos/ean";
import { MAX_ETIQUETAS_PRODUTO } from "@/lib/produtos/etiqueta";
import { lerConfigEtiqueta } from "@/lib/produtos/etiqueta-server";
import { pode } from "@/lib/permissoes";
import { formatarData } from "@/lib/utils";
import { EtiquetasProdutoClient } from "./etiquetas-client";

export const metadata: Metadata = { title: "Etiquetas de produto" };

/**
 * Frente F (item 4): ETIQUETA DE PRODUTO (da linha ou do lote da lista de produtos). Nome, código, preço de venda,
 * unidade, local e o código de barras EAN-13 (quando o GTIN do produto confere). Quem vê a lista de produtos imprime.
 * Só produtos da empresa da sessão; a ordem é a da seleção.
 */
export default async function EtiquetasProdutoPage({ searchParams }: { searchParams: Promise<{ ids?: string; impressao?: string }> }) {
  const session = await exigirSessao();
  const empresaId = session.user.empresaId;
  const gerencia = pode(session.user.permissoes, "configuracoes", "gerenciar", session.user.role);
  const sp = await searchParams;
  const guardadas = await prisma.etiquetaImpressao.findMany({
    where: { empresaId }, orderBy: { criadoEm: "desc" }, take: 100, select: { id: true, nome: true, config: true, criadoEm: true, criadoPorId: true, criadoPor: { select: { nome: true } } },
  });
  // A impressão guardada abre com os produtos, as quantidades e o formato dela
  const aberta = sp.impressao ? await prisma.etiquetaImpressao.findFirst({ where: { id: sp.impressao, empresaId }, select: { id: true, nome: true, config: true } }) : null;
  const inicial = aberta ? lerConfigEtiqueta(aberta.config) : null;
  const ids = inicial?.ids ?? [...new Set(sp.ids?.split(",").map((s) => s.trim()).filter(Boolean) ?? [])].slice(0, MAX_ETIQUETAS_PRODUTO);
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
  return <EtiquetasProdutoClient etiquetas={etiquetas} empresa={empresa?.nomeFantasia || empresa?.nome || ""} voltar={hrefSecaoConfig("produtos")}
    key={aberta?.id ?? ids.join()} inicial={inicial} nomeInicial={aberta?.nome ?? ""}
    guardadas={guardadas.map((g) => ({ id: g.id, nome: g.nome, quando: formatarData(g.criadoEm), autor: g.criadoPor?.nome ?? null, produtos: lerConfigEtiqueta(g.config)?.ids.length ?? 0, apaga: g.criadoPorId === session.user.id || gerencia }))} />;
}
