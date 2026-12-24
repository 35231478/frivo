import { NextRequest, NextResponse } from "next/server";
import { notasDisponiveis } from "@/lib/compras/notas-disponiveis-server";
import { exigirPermissao } from "@/lib/permissoes-server";

/** GET ?fornecedorId= : as notas do fornecedor que a compra nova pode vincular. Compras › gerenciar; empresa da sessão */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("compras", "gerenciar");
  if (guard.erro) return guard.resposta;
  const fornecedorId = req.nextUrl.searchParams.get("fornecedorId")?.trim();
  return NextResponse.json(fornecedorId ? await notasDisponiveis(guard.session.user!.empresaId, fornecedorId) : []);
}
