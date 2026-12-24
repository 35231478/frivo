import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ultimaChavePix } from "@/lib/financeiro/chave-pix-server";

/** GET /api/contas-pagar/chave-pix?fornecedorId= — a última chave Pix usada com o fornecedor. Financeiro › Fluxo de caixa */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const fornecedorId = req.nextUrl.searchParams.get("fornecedorId") ?? "";
  return NextResponse.json({ chave: fornecedorId ? await ultimaChavePix(guard.session.user!.empresaId, fornecedorId) : null }, { headers: { "Cache-Control": "private, no-store" } });
}
