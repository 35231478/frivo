import { NextRequest, NextResponse } from "next/server";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { enviarResumosDaHora } from "@/lib/ia/resumo-manha-server";
import { responderRotina } from "@/lib/rotinas/servidor";

/**
 * Frivo IA, Fase 9: a rotina do RESUMO DA MANHÃ (vercel.json, uma por hora escolhível: 5h, 6h, 7h, 8h e 9h de
 * Brasília). Sai para quem ligou o resumo, já passou da hora escolhida e ainda não recebeu hoje. SÓ autoriza por
 * `Authorization: Bearer <CRON_SECRET>` (sem segredo configurado, fica desligada). Liberada no middleware (rota de
 * cron). Idempotente: a chave do dia por pessoa segura a rotina que roda de novo.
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
  return responderRotina("resumo-manha", () => enviarResumosDaHora(), req);
}
