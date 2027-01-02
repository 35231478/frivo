import { NextRequest, NextResponse } from "next/server";
import { empresaDoToken } from "@/lib/publico/empresa-do-link";
import { respostaPdfIndisponivel } from "@/lib/publico/pdf-indisponivel";
import { carregarBoletim } from "@/lib/projetos/medicao-aprovacao-server";
import { quemAssinouMascarado } from "@/lib/publico/cpf-de-quem-assinou";
import { gerarPdfBoletim } from "@/lib/projetos/boletim-pdf";
import { caminhoFotoClienteDiario } from "@/lib/projetos/diario";
import { lerOpcoesDiario } from "@/lib/projetos/opcoes-link";
import { medicaoObraVencidaNoLink } from "@/lib/publico/validade-server";
import { rascunhoParaQuemAbre } from "@/lib/publico/rascunho-server";
import { medicaoCancelada } from "@/lib/publico/cancelado";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

/**
 * GET ?o=&baixar=1 — o boletim da medição em PDF, pelo link público (?baixar=1 baixa). Nunca custos. O diário de obra
 * do período da medição só com as opções assinadas (`o`).
 */
async function responder(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const url = new URL(req.url);
  const o = url.searchParams.get("o");
  const op = lerOpcoesDiario(o, token);
  const diario = op.diario && o ? { anotacoes: op.anotacoes, srcFoto: (f: { id: string }) => `${url.origin}${caminhoFotoClienteDiario(f.id, { medicao: token }, o)}` } : null;
  const b = await carregarBoletim({ token }, url.origin, new Date(), { diario });
  if (!b) return NextResponse.json({ erro: "Medição não encontrada. Confira o link com a empresa." }, { status: 404 });
  if (medicaoCancelada(b.situacao)) return respostaPdfIndisponivel(req, "cancelado", () => empresaDoToken("medicaoObra", token));
  if (await rascunhoParaQuemAbre({ status: b.situacao, empresaId: b.empresaId })) return respostaPdfIndisponivel(req, "medicao-em-revisao", () => empresaDoToken("medicaoObra", token));
  if (await medicaoObraVencidaNoLink(token)) return respostaPdfIndisponivel(req, "vencido", () => empresaDoToken("medicaoObra", token));
  return respostaPdfArquivo(await gerarPdfBoletim({ ...b, aprovacao: quemAssinouMascarado(b.aprovacao) }), !url.searchParams.get("baixar"));
}

export const GET = rotaDoLink(responder);
