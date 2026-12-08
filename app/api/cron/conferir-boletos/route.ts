import { NextRequest, NextResponse } from "next/server";
import { conferirBoletosDeTodasEmpresas } from "@/lib/financeiro/boleto-conferir-server";

/**
 * Conferência automática dos boletos (vercel.json, 1×/dia): confere no banco os boletos em aberto de
 * todas as empresas com o Inter ligado — o que o aviso de pagamento (webhook) deixou de dar baixa.
 * SÓ autoriza por `Authorization: Bearer <CRON_SECRET>` (sem segredo configurado, fica desligada).
 * Liberada no middleware (rota de cron).
 */
export const maxDuration = 300;

function autorizado(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return req.headers.get("authorization") === `Bearer ${secret}`;
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  const empresas = await conferirBoletosDeTodasEmpresas(Date.now() + 270_000);
  return NextResponse.json({ ok: true, empresas });
}
