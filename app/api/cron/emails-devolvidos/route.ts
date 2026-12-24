import { NextRequest, NextResponse } from "next/server";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { conferirEmailsDevolvidos } from "@/lib/email-devolvido-server";
import { responderRotina } from "@/lib/rotinas/servidor";

/**
 * E-mails de cobrança devolvidos (vercel.json, 3×/dia, de segunda a sábado, depois da régua): pergunta ao Resend o que
 * aconteceu com os e-mails de cobrança dos últimos dias e escreve no histórico da conta os que voltaram. Não envia nada.
 * SÓ autoriza por `Authorization: Bearer <CRON_SECRET>` (sem segredo configurado, fica desligada).
 * Liberada no middleware (rota de cron). Idempotente: o que voltou é marcado uma vez só.
 */
export const maxDuration = 300;

function autorizado(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return segredoDoCronConfere(req.headers.get("authorization"), secret); // SEG-31: tempo constante
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  return responderRotina("emails-devolvidos", () => conferirEmailsDevolvidos(), req);
}
