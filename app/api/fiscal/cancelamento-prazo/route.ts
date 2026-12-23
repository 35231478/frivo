import { NextRequest, NextResponse } from "next/server";
import { exigirAlgumaPermissao, exigirPermissao } from "@/lib/permissoes-server";
import { ErroCancelamento, regraDePrazo, salvarRegraDePrazo } from "@/lib/nfse/cancelamento-server";

/**
 * Prazo da prefeitura para cancelar a NFS-e (Dados fiscais › Cancelamento da NFS-e). Ver: Fiscal ou Cancelar NFS-e;
 * mudar: Fiscal (quem configura o emitente). Empresa da sessão.
 */
export async function GET() {
  const guard = await exigirAlgumaPermissao([["financeiro", "fiscal"], ["financeiro", "cancelarNfse"]]);
  if (guard.erro) return guard.resposta;
  return NextResponse.json(await regraDePrazo(guard.session.user!.empresaId));
}

export async function PUT(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  const corpo = await req.json().catch(() => null);
  try {
    return NextResponse.json(await salvarRegraDePrazo(guard.session.user!.empresaId, corpo?.tipo, corpo?.valor));
  } catch (e) {
    if (e instanceof ErroCancelamento) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
