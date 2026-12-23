import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { corpoErroConta, ErroConta } from "@/lib/financeiro/parcelas-server";
import { reabrirContaPagar } from "@/lib/financeiro/reabrir-server";
import { recusaFolha } from "@/lib/financeiro/sigilo-folha-server";

/** Reabre a conta cancelada (a mesma permissão de cancelar) */
export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  // A conta de folha só se reabre com a permissão Folha, como as outras ações dela
  const folha = await recusaFolha(u, id);
  if (folha) return folha;
  try {
    await reabrirContaPagar({ empresaId: u.empresaId, id, usuarioId: u.id ?? null });
  } catch (e) {
    if (e instanceof ErroConta) return NextResponse.json(corpoErroConta(e), { status: e.status });
    throw e;
  }
  return NextResponse.json({ ok: true });
}
