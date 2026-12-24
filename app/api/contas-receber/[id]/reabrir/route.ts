import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { corpoErroConta, ErroConta } from "@/lib/financeiro/parcelas-server";
import { conferirBoletoDaConta } from "@/lib/financeiro/boleto-conferir-server";
import { reabrirContaReceber } from "@/lib/financeiro/reabrir-server";

/**
 * Reabre a conta cancelada (a mesma permissão de cancelar). O boleto que o cliente pagou com ela cancelada é conferido no
 * banco e a baixa entra; com o banco fora do ar, a conta fica reaberta com a marca "Pago no banco e a conta não baixou".
 */
export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  let recebida = false;
  try {
    const { boletoPago } = await reabrirContaReceber({ empresaId: u.empresaId, id, usuarioId: u.id ?? null });
    if (boletoPago) recebida = (await conferirBoletoDaConta(u.empresaId, id)).conferencia === "PAGO";
  } catch (e) {
    if (e instanceof ErroConta) return NextResponse.json(corpoErroConta(e), { status: e.status });
    throw e;
  }
  return NextResponse.json({ ok: true, recebida });
}
