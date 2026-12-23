import { NextRequest, NextResponse } from "next/server";
import { carregarDocumentoAditivo } from "@/lib/projetos/aditivo-server";
import { gerarPdfAditivo } from "@/lib/projetos/aditivo-pdf";
import { aditivoVencidoNoLink, respostaLinkVencido } from "@/lib/publico/validade-server";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";

/** GET ?baixar=1 — o aditivo em PDF, pelo link público (obra ativa, aditivo não cancelado). Nunca custos. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const d = await carregarDocumentoAditivo({ token });
  if (!d) return NextResponse.json({ erro: "Aditivo não encontrado." }, { status: 404 });
  if (await aditivoVencidoNoLink(token)) return respostaLinkVencido();
  return respostaPdfArquivo(await gerarPdfAditivo(d), !new URL(req.url).searchParams.get("baixar"));
}
