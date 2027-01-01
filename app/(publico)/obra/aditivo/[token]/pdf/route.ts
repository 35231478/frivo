import { NextRequest, NextResponse } from "next/server";
import { empresaDoToken } from "@/lib/publico/empresa-do-link";
import { respostaPdfIndisponivel } from "@/lib/publico/pdf-indisponivel";
import { carregarDocumentoAditivo } from "@/lib/projetos/aditivo-server";
import { gerarPdfAditivo } from "@/lib/projetos/aditivo-pdf";
import { rascunhoParaQuemAbre } from "@/lib/publico/rascunho-server";
import { aditivoVencidoNoLink } from "@/lib/publico/validade-server";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";

/** GET ?baixar=1 — o aditivo em PDF, pelo link público (obra ativa, aditivo não cancelado). Nunca custos. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const d = await carregarDocumentoAditivo({ token });
  if (!d) return NextResponse.json({ erro: "Aditivo não encontrado. Confira o link com a empresa." }, { status: 404 });
  if (await rascunhoParaQuemAbre({ status: d.situacao, empresaId: d.empresaId })) return respostaPdfIndisponivel(req, "aditivo-em-revisao", () => empresaDoToken("aditivo", token));
  if (await aditivoVencidoNoLink(token)) return respostaPdfIndisponivel(req, "vencido", () => empresaDoToken("aditivo", token));
  return respostaPdfArquivo(await gerarPdfAditivo(d), !new URL(req.url).searchParams.get("baixar"));
}
