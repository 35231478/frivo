import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroRecebidas } from "@/lib/notas-recebidas/servidor";
import { contasParaVincular } from "@/lib/notas-recebidas/lancar-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/fiscal/recebidas/[id]/contas?q= — as contas a pagar para o Vincular: sem texto, as parecidas com a nota e
 * as do mesmo fornecedor; com texto, por número, descrição ou fornecedor. Financeiro › fluxo de caixa (quem vincula);
 * empresa da sessão.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  try {
    return NextResponse.json(await contasParaVincular(guard.session.user!.empresaId, id, req.nextUrl.searchParams.get("q") ?? "", semFolhaPara(guard.session.user!)));
  } catch (e) {
    if (e instanceof ErroRecebidas) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
