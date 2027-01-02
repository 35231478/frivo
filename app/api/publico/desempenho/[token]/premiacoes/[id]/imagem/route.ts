import { NextRequest, NextResponse } from "next/server";
import { bytesDaImagem, CABECALHOS_IMAGEM_PREMIACAO } from "@/lib/desempenho/premiacoes-server";
import { imagemDaTvComModulo } from "@/lib/desempenho/tv-modulo-server";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

/** A imagem do brinde para a TV: só com o link válido da empresa dona da premiação. */
async function responder(_: NextRequest, { params }: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await params;
  const imagem = await imagemDaTvComModulo(token, id);
  const arquivo = imagem ? bytesDaImagem(imagem) : null;
  if (!arquivo) return NextResponse.json({ erro: "Imagem não encontrada. Confira o link com a empresa." }, { status: 404 });
  return new NextResponse(new Uint8Array(arquivo.bytes), { headers: { "Content-Type": arquivo.tipo, "Cache-Control": "no-store", ...CABECALHOS_IMAGEM_PREMIACAO } });
}

export const GET = rotaDoLink(responder, { soConfere: true });
