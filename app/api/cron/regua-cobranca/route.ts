import { NextRequest, NextResponse } from "next/server";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { processarReguaCobranca } from "@/lib/financeiro/regua-cobranca-server";
import { responderEmPartes } from "@/lib/rotinas/partes";

/**
 * Cobrança C2 — rotina diária da RÉGUA DE COBRANÇA (vercel.json, 1×/dia de manhã em Brasília, depois da conferência dos
 * boletos no banco, para não lembrar quem já pagou): os lembretes por e-mail das parcelas em aberto nos dias da régua.
 * SÓ autoriza por `Authorization: Bearer <CRON_SECRET>` (sem segredo configurado, fica desligada).
 * Liberada no middleware (rota de cron). Idempotente: rodar de novo no mesmo dia não repete nenhum lembrete.
 * Em partes: perto do prazo da função para de começar envios e chama a parte seguinte (lib/rotinas/partes).
 */
export const maxDuration = 300;

function autorizado(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return segredoDoCronConfere(req.headers.get("authorization"), secret); // SEG-31: tempo constante
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  return responderEmPartes(req, "regua-cobranca", (prazo) => processarReguaCobranca({ prazo }));
}
