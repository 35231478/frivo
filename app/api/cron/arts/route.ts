import { NextRequest, NextResponse } from "next/server";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { processarRenovacoesArt } from "@/lib/arts/renovacao-server";
import { responderRotina } from "@/lib/rotinas/servidor";
import { limparVencidasDeTodas } from "@/lib/exportacao/segundo-plano";

/**
 * Anotações 01/12 (D3) — rotina diária da RENOVAÇÃO DA ART (vercel.json, 1×/dia de manhã em Brasília): o e-mail ao
 * RT nos dias do aviso e do lembrete de cada empresa que ligou a renovação. SÓ autoriza por
 * `Authorization: Bearer <CRON_SECRET>`. Liberada no middleware (rota de cron). Idempotente: rodar de novo no mesmo
 * dia não repete nenhum e-mail.
 *
 * LGPD: aproveita a passada diária para apagar os arquivos de exportação vencidos (lib/exportacao/segundo-plano).
 */
export const maxDuration = 300;

function autorizado(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return segredoDoCronConfere(req.headers.get("authorization"), secret); // SEG-31: tempo constante
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  await limparVencidasDeTodas().catch((e) => console.error("[exportacao] limpeza das vencidas", e));
  return responderRotina("arts", () => processarRenovacoesArt(), req);
}
