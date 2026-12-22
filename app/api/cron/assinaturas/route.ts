import { NextRequest, NextResponse } from "next/server";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { conferirAssinaturas } from "@/lib/assinatura/servidor";

/**
 * Conferência diária das faturas da assinatura do Frivo no Asaas (vercel.json): corrige o que um aviso perdido deixou
 * para trás. Só com a chave do Asaas configurada; sem ela, não faz nada. Autoriza só por Authorization: Bearer
 * <CRON_SECRET>. Liberada no middleware (rota de cron).
 */
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!segredoDoCronConfere(req.headers.get("authorization"), secret)) {
    return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  }
  return NextResponse.json({ ok: true, ...(await conferirAssinaturas()) });
}
