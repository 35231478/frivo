import { NextRequest, NextResponse, after } from "next/server";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { MAX_PARTES, chamarParte, enviarAgendadosDoDia } from "@/lib/relatorios/agendador-server";
import { responderRotina } from "@/lib/rotinas/servidor";

/**
 * Rotina diária do AGENDADOR DE RELATÓRIOS (vercel.json, 6h51 em Brasília, antes do expediente): os agendamentos ativos
 * que saem hoje, com o período que acabou de fechar. SÓ autoriza por `Authorization: Bearer <CRON_SECRET>` (sem segredo
 * configurado, fica desligada). Liberada no middleware (rota de cron). Idempotente: rodar de novo no mesmo dia não
 * repete nenhum envio (a chave do dia por agendamento).
 *
 * Em partes: cada parte para de começar agendamentos antes do limite da função. Se sobrou algum, a rota chama a parte
 * seguinte (com o mesmo segredo), que continua de onde esta parou. No máximo MAX_PARTES por dia, para não rodar em laço.
 */
export const maxDuration = 300;

function autorizado(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return segredoDoCronConfere(req.headers.get("authorization"), secret);
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  const parte = Math.max(1, Math.min(MAX_PARTES, Number(req.nextUrl.searchParams.get("parte")) || 1));
  // Rotinas: cada parte é uma rodada registrada (com a trava); a seguinte é chamada depois que esta solta a trava
  let continua = false;
  const resposta = await responderRotina("relatorios-agendados", async () => {
    const resumo = await enviarAgendadosDoDia();
    continua = resumo.faltam > 0 && parte < MAX_PARTES;
    return { ...resumo, parte, continua };
  });
  if (continua) after(() => chamarParte(parte + 1));
  return resposta;
}
