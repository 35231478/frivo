import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { consultarNfeProduto, ErroNfe } from "@/lib/nfe/emissao-nfe-server";

/**
 * NF-e de produto (PR3): a situação da nota. Em transmissão, pergunta ao PlugNotas (sandbox) e grava o que mudou
 * (número, chave, protocolo, motivo da falha). Financeiro › Emitir NF-e; só a empresa da sessão.
 *
 *   GET /api/fiscal/nfe/{id}
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "emitirNfe");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const user = guard.session.user!;
  try {
    return NextResponse.json({ nota: await consultarNfeProduto(user.empresaId, id, user.id ?? null) });
  } catch (e) {
    if (e instanceof ErroNfe) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
