import { NextRequest, NextResponse } from "next/server";
import { carregarBoletim } from "@/lib/projetos/medicao-aprovacao-server";
import { gerarPdfBoletim } from "@/lib/projetos/boletim-pdf";
import { caminhoFotoClienteDiario } from "@/lib/projetos/diario";
import { lerOpcoesDiario } from "@/lib/projetos/opcoes-link";
import { medicaoObraVencidaNoLink, respostaLinkVencido } from "@/lib/publico/validade-server";
import { medicaoCancelada, MSG_DOCUMENTO_CANCELADO } from "@/lib/publico/cancelado";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";

/**
 * GET ?o=&baixar=1 — o boletim da medição em PDF, pelo link público (?baixar=1 baixa). Nunca custos. O diário de obra
 * do período da medição só com as opções assinadas (`o`).
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const url = new URL(req.url);
  const o = url.searchParams.get("o");
  const op = lerOpcoesDiario(o, token);
  const diario = op.diario && o ? { anotacoes: op.anotacoes, srcFoto: (f: { id: string }) => `${url.origin}${caminhoFotoClienteDiario(f.id, { medicao: token }, o)}` } : null;
  const b = await carregarBoletim({ token }, url.origin, new Date(), { diario });
  if (!b) return NextResponse.json({ erro: "Medição não encontrada." }, { status: 404 });
  if (medicaoCancelada(b.situacao)) return NextResponse.json({ erro: MSG_DOCUMENTO_CANCELADO }, { status: 410 });
  if (await medicaoObraVencidaNoLink(token)) return respostaLinkVencido();
  return respostaPdfArquivo(await gerarPdfBoletim(b), !url.searchParams.get("baixar"));
}
