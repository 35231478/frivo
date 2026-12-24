import { NextRequest, NextResponse } from "next/server";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { rodarAutonomiaNivel3 } from "@/lib/ia/autonomia-rotina-server";
import { responderEmPartes } from "@/lib/rotinas/partes";

/**
 * Frivo IA, Fase 6: a rotina diária do nível 3 de autonomia ("Fazer e avisar"; vercel.json, 1x por dia). Hoje só gera
 * as OS do PMOC que faltam, nas empresas que puseram esse tipo no nível 3 (lib/ia/autonomia-rotina-server). SÓ
 * autoriza por `Authorization: Bearer <CRON_SECRET>`. Idempotente: o "criar" do cronograma não duplica OS.
 */
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !segredoDoCronConfere(req.headers.get("authorization"), secret)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  // Rotinas: a rodada fica registrada na tela do dono do Frivo, como as demais rotinas agendadas
  return responderEmPartes(req, "ia-autonomia", (prazo) => rodarAutonomiaNivel3(new Date(), prazo));
}
