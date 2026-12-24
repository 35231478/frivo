import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { clienteDoRegime } from "@/lib/financeiro/retencoes-server";
import { regimeDoCliente } from "@/lib/financeiro/regra-retencao";

/**
 * O regime do cliente (Simples, Regime normal ou Órgão público) para a regra de retenção da Nova receita.
 * GET ?clienteId=. Só o cliente da empresa da sessão; quem lança receita (Financeiro › Contas a receber) pode ver.
 */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const clienteId = req.nextUrl.searchParams.get("clienteId")?.trim();
  if (!clienteId) return NextResponse.json({ erro: "Escolha o cliente." }, { status: 400 });
  const cliente = await clienteDoRegime(guard.session.user!.empresaId, clienteId);
  if (!cliente) return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json({ regime: regimeDoCliente(cliente) });
}
