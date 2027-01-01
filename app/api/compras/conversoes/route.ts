import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { SELECT_CONVERSOES, conversoesDe } from "@/lib/produtos/conversao-compra-server";

/** GET ?produtoId=… : as conversões de unidade na compra do cadastro do produto, para o item do pedido começar com elas */
export async function GET(req: NextRequest) {
  const guard = await exigirAlgumaPermissao([["compras", "visualizar"], ["ordens", "editar"], ["orcamentos", "editar"], ["projetos", "editar"]]);
  if (guard.erro) return guard.resposta;
  const id = new URL(req.url).searchParams.get("produtoId") ?? "";
  const produto = id ? await prisma.produto.findFirst({ where: { id, empresaId: guard.session.user!.empresaId }, select: { conversoesCompra: SELECT_CONVERSOES } }) : null;
  return NextResponse.json(produto ? conversoesDe(produto) : []);
}
