import { NextRequest, NextResponse } from "next/server";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { buscarRecebidasDeTodas } from "@/lib/notas-recebidas/servidor";
import { responderRotina } from "@/lib/rotinas/servidor";

/**
 * Rotina diária das NOTAS RECEBIDAS (vercel.json, 1×/dia de manhã em Brasília): busca no PlugNotas as NFS-e recebidas
 * de cada empresa com a busca ligada. SÓ autoriza por `Authorization: Bearer <CRON_SECRET>`. Liberada no middleware
 * (rota de cron). Idempotente: a chave única por empresa não deixa a mesma nota entrar duas vezes.
 */
export const maxDuration = 300;

function autorizado(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return segredoDoCronConfere(req.headers.get("authorization"), secret); // SEG-31: tempo constante
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  return responderRotina("notas-recebidas", () => buscarRecebidasDeTodas(), req);
}
