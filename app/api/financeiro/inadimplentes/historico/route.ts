import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { historicoCobrancaCliente } from "@/lib/financeiro/inadimplentes-server";

/** O histórico de cobranças do cliente (Inadimplentes): a permissão do Contas a receber; só a empresa de quem chama */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const clienteId = req.nextUrl.searchParams.get("clienteId")?.trim();
  if (!clienteId) return NextResponse.json({ erro: "Informe o cliente." }, { status: 400 });
  return NextResponse.json(await historicoCobrancaCliente(guard.session.user.empresaId, clienteId));
}
