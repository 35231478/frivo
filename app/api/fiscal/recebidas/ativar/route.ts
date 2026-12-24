import { NextResponse } from "next/server";
import { exigirModuloNaApi, exigirPermissao } from "@/lib/permissoes-server";
import { ativarBusca, desativarBusca, ErroRecebidas } from "@/lib/notas-recebidas/servidor";

/** O PATCH no PlugNotas e a primeira busca (o mês atual e o anterior) */
export const maxDuration = 120;

/**
 * POST /api/fiscal/recebidas/ativar — liga a busca automática das NFS-e recebidas no emitente do PlugNotas e já faz
 * a primeira busca. Financeiro › Fiscal (quem cuida do certificado e do emitente); empresa da sessão.
 */
export async function POST() {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  // A tela pede o módulo Fiscal (NFS-e); a rota também: com ele desligado, não chama o PlugNotas (varredura 22/12)
  const semFiscal = await exigirModuloNaApi(guard.session.user!.empresaId, "fiscal");
  if (semFiscal) return semFiscal;
  try {
    const r = await ativarBusca(guard.session.user!.empresaId);
    return NextResponse.json(r);
  } catch (e) {
    if (e instanceof ErroRecebidas) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}

/** DELETE — desliga a busca. A mesma permissão de ligar; vale também com o módulo Fiscal (NFS-e) desligado. */
export async function DELETE() {
  const guard = await exigirPermissao("financeiro", "fiscal");
  if (guard.erro) return guard.resposta;
  await desativarBusca(guard.session.user!.empresaId);
  return NextResponse.json({ ok: true });
}
