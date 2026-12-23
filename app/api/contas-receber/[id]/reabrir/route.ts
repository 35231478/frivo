import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { corpoErroConta, ErroConta } from "@/lib/financeiro/parcelas-server";
import { reabrirContaReceber } from "@/lib/financeiro/reabrir-server";

/** Reabre a conta cancelada (a mesma permissão de cancelar) */
export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  try {
    await reabrirContaReceber({ empresaId: u.empresaId, id, usuarioId: u.id ?? null });
  } catch (e) {
    if (e instanceof ErroConta) return NextResponse.json(corpoErroConta(e), { status: e.status });
    throw e;
  }
  return NextResponse.json({ ok: true });
}
