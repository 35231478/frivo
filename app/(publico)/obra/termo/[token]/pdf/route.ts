import { NextRequest, NextResponse } from "next/server";
import { empresaDoToken } from "@/lib/publico/empresa-do-link";
import { respostaPdfIndisponivel } from "@/lib/publico/pdf-indisponivel";
import { carregarTermo } from "@/lib/projetos/entrega-server";
import { quemAssinouMascarado } from "@/lib/publico/cpf-de-quem-assinou";
import { gerarPdfTermo } from "@/lib/projetos/termo-pdf";
import { termoVencidoNoLink } from "@/lib/publico/validade-server";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

/** GET ?baixar=1 — o termo de entrega em PDF, pelo link público (só o token atual, da obra ativa). Nunca custos. */
async function responder(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await carregarTermo({ token });
  if (!t) return NextResponse.json({ erro: "Termo não encontrado. Confira o link com a empresa." }, { status: 404 });
  if (await termoVencidoNoLink(token)) return respostaPdfIndisponivel(req, "vencido", () => empresaDoToken("termo", token));
  return respostaPdfArquivo(await gerarPdfTermo({ ...t, assinatura: quemAssinouMascarado(t.assinatura) }), !new URL(req.url).searchParams.get("baixar"));
}

export const GET = rotaDoLink(responder);
