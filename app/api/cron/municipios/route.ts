import { NextRequest, NextResponse } from "next/server";
import { segredoDoCronConfere } from "@/lib/cron/segredo";
import { garantirTabelaMunicipios } from "@/lib/municipios/municipios-server";
import { responderRotina } from "@/lib/rotinas/servidor";

/**
 * Rotina diária da lista nacional de municípios (vercel.json): deixa a tabela "municipios" igual à lista do código
 * (lib/municipios/lista-ibge.json). Idempotente: com a tabela completa, só conta e não escreve nada. SÓ autoriza por
 * `Authorization: Bearer <CRON_SECRET>`. Liberada no middleware (rota de cron).
 */
export const maxDuration = 120;

function autorizado(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  return segredoDoCronConfere(req.headers.get("authorization"), secret); // SEG-31: tempo constante
}

export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ erro: "Não autorizado" }, { status: 401 });
  return responderRotina("municipios", () => garantirTabelaMunicipios());
}
