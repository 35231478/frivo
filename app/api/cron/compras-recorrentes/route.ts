import { NextRequest, NextResponse } from "next/server";
import { responderRotina } from "@/lib/rotinas/servidor";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { processarRecorrencias } from "@/lib/compras/recorrencia-server";
import { responderRotina } from "@/lib/rotinas/servidor";

/**
 * Frente F, item 3: rotina diária dos PEDIDOS DE COMPRA RECORRENTES (vercel.json, 1×/dia de manhã em Brasília): gera
 * o pedido "Solicitado" de cada regra que vence até hoje e avança a próxima data.
 * SÓ autoriza por `Authorization: Bearer <CRON_SECRET>` (sem segredo configurado, fica desligada).
 * Liberada no middleware (rota de cron). Idempotente: rodar de novo no mesmo dia não gera outro pedido.
 */
export const maxDuration = 300;

function autorizado(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return segredoDoCronConfere(req.headers.get("authorization"), secret);
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  // Rotinas: a rodada fica registrada na tela do dono do Frivo, como as demais rotinas agendadas
  return responderRotina("compras-recorrentes", () => processarRecorrencias());
}
