import { NextRequest, NextResponse } from "next/server";
import { processarOcorrencias } from "@/lib/ocorrencias/avisos-server";

/**
 * A34 — rotina diária das OCORRÊNCIAS (vercel.json, 1×/dia de manhã em Brasília): regrava as etapas, escalona, manda os
 * lembretes da etapa parada e o resumo diário. SÓ autoriza por `Authorization: Bearer <CRON_SECRET>`. Liberada no
 * middleware (rota de cron). Idempotente: o escalonamento e o lembrete de cada etapa saem uma vez.
 */
export const maxDuration = 300;

function autorizado(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return req.headers.get("authorization") === `Bearer ${secret}`;
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  const resumo = await processarOcorrencias();
  return NextResponse.json({ ok: true, ...resumo });
}
