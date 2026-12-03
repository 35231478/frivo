import { NextRequest, NextResponse } from "next/server";
import { processarRenovacoesArt } from "@/lib/arts/renovacao-server";

/**
 * Anotações 01/12 (D3) — rotina diária da RENOVAÇÃO DA ART (vercel.json, 1×/dia de manhã em Brasília): o e-mail ao
 * RT nos dias do aviso e do lembrete de cada empresa que ligou a renovação. SÓ autoriza por
 * `Authorization: Bearer <CRON_SECRET>`. Liberada no middleware (rota de cron). Idempotente: rodar de novo no mesmo
 * dia não repete nenhum e-mail.
 */
export const maxDuration = 300;

function autorizado(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return req.headers.get("authorization") === `Bearer ${secret}`;
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  const resumo = await processarRenovacoesArt();
  return NextResponse.json({ ok: true, ...resumo });
}
