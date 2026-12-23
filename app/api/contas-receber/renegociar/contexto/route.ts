import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroConta, corpoErroConta } from "@/lib/financeiro/parcelas-server";
import { contextoDaRenegociacao } from "@/lib/financeiro/renegociacao-contexto-server";

/** O que a tela de renegociar precisa além das contas: contato, contas bancárias, boleto (ligado? encargos) e lembrete */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const clienteId = req.nextUrl.searchParams.get("clienteId");
  if (!clienteId) return NextResponse.json({ erro: "Informe o cliente." }, { status: 400 });
  try {
    return NextResponse.json(await contextoDaRenegociacao(guard.session.user!.empresaId, clienteId));
  } catch (e) {
    if (e instanceof ErroConta) return NextResponse.json(corpoErroConta(e), { status: e.status });
    throw e;
  }
}
