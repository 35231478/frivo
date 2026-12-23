import { NextRequest, NextResponse } from "next/server";
import { ROTA_RECEBIDO } from "@/lib/compartilhar/regras";

/**
 * POST /api/compartilhar: o destino do Compartilhar do Android. Quem atende é o service worker, no aparelho
 * (worker/index.ts), e o arquivo nem chega aqui. Só chega quando o aplicativo acabou de ser instalado e ainda não o
 * ligou: o arquivo não é lido nem guardado, e a tela pede para compartilhar de novo.
 */
export async function POST(req: NextRequest) {
  return NextResponse.redirect(new URL(`${ROTA_RECEBIDO}?falhou=1`, req.nextUrl.origin), 303);
}
