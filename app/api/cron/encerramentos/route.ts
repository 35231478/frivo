import { NextRequest, NextResponse } from "next/server";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { responderRotina } from "@/lib/rotinas/servidor";
import { rodarEncerramentos } from "@/lib/encerramento/lista-server";

/**
 * LGPD, rotina diária das contas em encerramento (vercel.json): os avisos de 30, 7 e 1 dia e, no fim do prazo, a LISTA do
 * que seria apagado. Não apaga nada (lib/encerramento/lista-server). Só autoriza por `Authorization: Bearer <CRON_SECRET>`.
 */
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !segredoDoCronConfere(req.headers.get("authorization"), secret)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  return responderRotina("encerramentos", () => rodarEncerramentos());
}
