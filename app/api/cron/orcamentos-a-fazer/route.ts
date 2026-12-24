import { NextRequest, NextResponse } from "next/server";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { processarAvisosPendencias } from "@/lib/orcamentos/pendencia-server";
import { responderRotina } from "@/lib/rotinas/servidor";

/**
 * R5 — rotina diária do "ORÇAMENTO A FAZER" (vercel.json, 1×/dia de manhã em Brasília): o e-mail de prazo vencido a
 * quem faz orçamento (Orçamentos › Criar) e o da pendência nova que não saiu na hora. SÓ autoriza por
 * `Authorization: Bearer <CRON_SECRET>`. Liberada no middleware (rota de cron). Idempotente: cada aviso sai uma vez.
 */
export const maxDuration = 300;

function autorizado(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return segredoDoCronConfere(req.headers.get("authorization"), secret); // SEG-31: tempo constante
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  return responderRotina("orcamentos-a-fazer", () => processarAvisosPendencias(), req);
}
