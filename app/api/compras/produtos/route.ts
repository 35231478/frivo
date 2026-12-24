import { codigoDoProduto } from "@/lib/produtos/codigo";
import { ignorarAcento } from "@/lib/busca-sem-acento";
import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ranquearSugestoes } from "@/lib/listagem";
import { custosMedios } from "@/lib/estoque/custo";
import { conversoesDe, SELECT_CONVERSOES } from "@/lib/produtos/conversao-compra-server";

/**
 * GET /api/compras/produtos?q=gas (ou o código: ?q=15) — produtos ATIVOS da empresa da sessão para o de-para da nota
 * (id, nome, unidade, saldo, preço de venda, margem alvo e custo médio — para a tela
 * avisar se o custo mudou; os ~8 que mais combinam). Estoque › gerenciar.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("estoque", "gerenciar");
  if (guard.erro) return guard.resposta;
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  // Só o número (código do produto) vale com 1 dígito: o produto 6 é achado por "6"
  if (q.length < 2 && !/^\d$/.test(q)) return NextResponse.json({ produtos: [] });
  const empresaId = guard.session.user!.empresaId;
  const achados = await prisma.produto.findMany({
    // Kit não se compra: o que entra são os produtos dele
    where: await ignorarAcento("Produto", empresaId, { empresaId, ativo: true, kit: { is: null }, OR: [
      { sku: { contains: q, mode: "insensitive" } },
      { nome: { contains: q, mode: "insensitive" } }, { descricao: { contains: q, mode: "insensitive" } },
      ...(/^\d{1,9}$/.test(q) ? [{ codigo: Number(q) }] : []),
    ] } satisfies Prisma.ProdutoWhereInput),
    select: { id: true, codigo: true, sku: true, nome: true, unidade: true, saldo: true, valorPadrao: true, margemVenda: true, ncm: true, cest: true, gtin: true, origemMercadoria: true, unidadeTributavel: true, conversoesCompra: SELECT_CONVERSOES }, orderBy: [{ nome: "asc" }, { id: "asc" }], take: 2000,
  });
  const ranqueados = ranquearSugestoes(achados.map((p) => ({ ...p, rotulo: p.nome, detalhe: codigoDoProduto(p) == null ? null : String(codigoDoProduto(p)) })), q, 8);
  const custos = await custosMedios(empresaId, ranqueados.map((p) => p.id));
  return NextResponse.json({
    produtos: ranqueados.map((p) => ({
      id: p.id, codigo: codigoDoProduto(p), nome: p.nome, unidade: p.unidade, saldo: Number(p.saldo),
      preco: p.valorPadrao == null ? null : Number(p.valorPadrao), margemVenda: p.margemVenda == null ? null : Number(p.margemVenda),
      custo: custos.get(p.id) ?? null, conversoes: conversoesDe(p),
      fiscal: { ncm: p.ncm, cest: p.cest, gtin: p.gtin, origemMercadoria: p.origemMercadoria, unidadeTributavel: p.unidadeTributavel },
    })),
  });
}
