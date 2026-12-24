import { codigoDoProduto } from "@/lib/produtos/codigo";
import { ignorarAcento } from "@/lib/busca-sem-acento";
import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ranquearSugestoes } from "@/lib/listagem";
import { COMPRAVEL, paraConciliacao, SELECT_PRODUTO_DA_NOTA } from "@/lib/compras/produtos-da-nota-server";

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
    where: await ignorarAcento("Produto", empresaId, { empresaId, ...COMPRAVEL, OR: [
      { sku: { contains: q, mode: "insensitive" } },
      { nome: { contains: q, mode: "insensitive" } }, { descricao: { contains: q, mode: "insensitive" } },
      ...(/^\d{1,9}$/.test(q) ? [{ codigo: Number(q) }] : []),
    ] } satisfies Prisma.ProdutoWhereInput),
    select: SELECT_PRODUTO_DA_NOTA, orderBy: [{ nome: "asc" }, { id: "asc" }], take: 2000,
  });
  const ranqueados = ranquearSugestoes(achados.map((p) => ({ ...p, rotulo: p.nome, detalhe: codigoDoProduto(p) == null ? null : String(codigoDoProduto(p)) })), q, 8);
  return NextResponse.json({ produtos: await paraConciliacao(empresaId, ranqueados) });
}
