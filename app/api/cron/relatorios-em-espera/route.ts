import { NextRequest, NextResponse } from "next/server";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { enviarRelatoriosEmEspera } from "@/lib/relatorio-envio/espera-server";
import { responderEmPartes } from "@/lib/rotinas/partes";

/**
 * Rotina da manhã, de segunda a sábado (vercel.json): o relatório automático das OS concluídas fora do horário de
 * mensagem (lib/mensagens/horario). SÓ autoriza por `Authorization: Bearer <CRON_SECRET>`. Liberada no middleware
 * (rota de cron). Rodar de novo no mesmo dia não repete nenhum e-mail.
 */
export const maxDuration = 300;

function autorizado(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return segredoDoCronConfere(req.headers.get("authorization"), secret); // SEG-31: tempo constante
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  return responderEmPartes(req, "relatorios-em-espera", (prazo, ctx) => enviarRelatoriosEmEspera(ctx, new Date(), prazo));
}
