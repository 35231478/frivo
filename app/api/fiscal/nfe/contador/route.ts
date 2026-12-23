import { NextRequest, NextResponse } from "next/server";
import { guardaDoPacote, responderPacote, SEM_CACHE } from "@/lib/contador/pacote-rotas";
import { enviarNfeAoContador, resumoParaContador } from "@/lib/nfe/contador-nfe-server";

/**
 * NF-e de produto › Ações › Enviar NF-e ao contador. A permissão é a do pacote do contador (Configurações › Gerenciar e
 * ver tudo o que ele vê); sempre a empresa da sessão. O período vem na URL, o mesmo da tela.
 *   GET  /api/fiscal/nfe/contador?mes=…   quantas notas, o período e quem recebe (não envia nada)
 *   POST /api/fiscal/nfe/contador?mes=…   envia, depois da confirmação
 */
export const maxDuration = 60;
const filtros = (req: NextRequest) => Object.fromEntries(req.nextUrl.searchParams.entries());

export async function GET(req: NextRequest) {
  const g = await guardaDoPacote();
  if (g.resposta) return g.resposta;
  return responderPacote(async () => NextResponse.json(await resumoParaContador(g.ator.empresaId, filtros(req)), { headers: SEM_CACHE }));
}

export async function POST(req: NextRequest) {
  const g = await guardaDoPacote();
  if (g.resposta) return g.resposta;
  return responderPacote(async () => NextResponse.json(await enviarNfeAoContador(g.ator.empresaId, filtros(req)), { headers: SEM_CACHE }));
}
