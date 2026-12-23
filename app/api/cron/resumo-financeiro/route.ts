import { NextRequest, NextResponse } from "next/server";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { enviarResumosFinanceiros } from "@/lib/notificacoes-email/avisos-financeiros-server";
import { avisarContasDoDiaDeTodas } from "@/lib/push/eventos-financeiro";
import { responderRotina } from "@/lib/rotinas/servidor";

/**
 * Resumo financeiro do dia (vercel.json, 1×/dia de manhã em Brasília): por e-mail, só para quem ligou o aviso em
 * Meu perfil › Preferências; e o aviso "Contas que vencem hoje" no celular (lib/push/eventos-financeiro). SÓ autoriza por `Authorization: Bearer <CRON_SECRET>`. Liberada no middleware (rota de cron).
 */
export const maxDuration = 300;

function autorizado(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return segredoDoCronConfere(req.headers.get("authorization"), secret); // SEG-31: tempo constante
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  // Rotinas: a rodada fica registrada na tela do dono do Frivo, como as demais rotinas agendadas
  return responderRotina("resumo-financeiro", async () => ({ ...(await enviarResumosFinanceiros()), noCelular: (await avisarContasDoDiaDeTodas()).avisados }));
}
