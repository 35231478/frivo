import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";

/**
 * A categoria e o centro de custo que a compra já sugere: os aprendidos do fornecedor (os mesmos que o lançamento da NF
 * usa). Empresa da sessão; fornecedor de outra empresa, ou sem padrão: vazio.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("compras", "visualizar");
  if (guard.erro) return guard.resposta;
  const id = req.nextUrl.searchParams.get("fornecedorId") ?? "";
  const f = id ? await prisma.fornecedor.findFirst({
    where: { id, empresaId: guard.session.user!.empresaId },
    select: { categoriaPadrao: { select: { id: true, ativo: true } }, centroCustoPadrao: { select: { id: true, ativo: true } } },
  }) : null;
  return NextResponse.json({ categoriaId: f?.categoriaPadrao?.ativo ? f.categoriaPadrao.id : null, centroCustoId: f?.centroCustoPadrao?.ativo ? f.centroCustoPadrao.id : null });
}
