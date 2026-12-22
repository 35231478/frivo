import { NextRequest, NextResponse } from "next/server";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { conferirAssinaturas } from "@/lib/assinatura/servidor";
import { avisarFimDoTeste } from "@/lib/assinatura/avisos-teste";
import { avisarFimDoDesconto } from "@/lib/assinatura/fim-do-desconto";

/**
 * Rotina diária da assinatura do Frivo (vercel.json): a conferência das faturas no Asaas, que corrige o que um aviso
 * perdido deixou para trás (só com a chave do Asaas), os avisos do fim do teste grátis por e-mail e o fim do desconto dos
 * cupons (aviso 7 dias antes e o valor do Asaas de volta ao preço cheio). Autoriza só por Authorization: Bearer
 * <CRON_SECRET>. Liberada no middleware (rota de cron).
 */
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!segredoDoCronConfere(req.headers.get("authorization"), secret)) {
    return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  }
  // A conferência das faturas no Asaas (só com a chave) e os avisos do fim do teste por e-mail (7, 3 e 1 dia)
  return NextResponse.json({ ok: true, ...(await conferirAssinaturas()), ...(await avisarFimDoTeste()), ...(await avisarFimDoDesconto()) });
}
