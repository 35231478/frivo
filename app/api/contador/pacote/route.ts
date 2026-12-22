import { NextRequest, NextResponse } from "next/server";
import { urlBasePublica } from "@/lib/acesso/recuperacao";
import { enviarPacote, historicoDoPacote } from "@/lib/contador/pacote-server";
import { guardaDoPacote, responderPacote, SEM_CACHE } from "@/lib/contador/pacote-rotas";

/**
 * Acesso e contador, PR 5: o pacote mensal do contador. GET = o histórico de envios; POST { mes: "AAAA-MM" } = monta e
 * envia agora para os contadores com acesso (lib/contador/pacote-server). Só a empresa da sessão.
 */
export const maxDuration = 300;

export async function GET() {
  const g = await guardaDoPacote();
  if (g.resposta) return g.resposta;
  return NextResponse.json({ envios: await historicoDoPacote(g.ator.empresaId) }, { headers: SEM_CACHE });
}

export async function POST(req: NextRequest) {
  const g = await guardaDoPacote();
  if (g.resposta) return g.resposta;
  const corpo = (await req.json().catch(() => ({}))) as { mes?: unknown };
  return responderPacote(async () => {
    const r = await enviarPacote({ ator: g.ator, mes: String(corpo.mes ?? ""), baseUrl: urlBasePublica(req.nextUrl.origin) });
    return NextResponse.json(r, { status: 201, headers: SEM_CACHE });
  });
}
