import { NextRequest, NextResponse } from "next/server";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { enviarAgendadosDoDia } from "@/lib/relatorios/agendador-server";
import { responderRotina } from "@/lib/rotinas/servidor";

/**
 * Rotina diária do AGENDADOR DE RELATÓRIOS (vercel.json, 6h51 em Brasília, antes do expediente): os agendamentos ativos
 * que saem hoje, com o período que acabou de fechar. SÓ autoriza por `Authorization: Bearer <CRON_SECRET>` (sem segredo
 * configurado, fica desligada). Liberada no middleware (rota de cron). Idempotente: rodar de novo no mesmo dia não
 * repete nenhum envio (a chave do dia por agendamento).
 */
export const maxDuration = 300;

function autorizado(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return segredoDoCronConfere(req.headers.get("authorization"), secret);
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  return responderRotina("relatorios-agendados", () => enviarAgendadosDoDia());
}
