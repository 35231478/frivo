import { NextRequest, NextResponse } from "next/server";
import { empresaDoToken } from "@/lib/publico/empresa-do-link";
import { respostaPdfIndisponivel } from "@/lib/publico/pdf-indisponivel";
import { periodoDoRelatorio } from "@/lib/projetos/relatorio";
import { carregarRelatorio } from "@/lib/projetos/relatorio-server";
import { gerarPdfRelatorio } from "@/lib/projetos/relatorio-pdf";
import { caminhoFotoClienteDiario } from "@/lib/projetos/diario";
import { lerOpcoesDiario } from "@/lib/projetos/opcoes-link";
import { relatorioObraVencidoNoLink } from "@/lib/publico/validade-server";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";
import { rotaDoLink } from "@/lib/publico/limite-do-link-server";

/**
 * GET ?de=&ate=&o=&baixar=1 — o relatório da obra em PDF, pelo link público (só com o token). Nunca custos. O diário de
 * obra só com as opções assinadas (`o`), no período assinado.
 */
async function responder(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const url = new URL(req.url);
  const q = url.searchParams;
  const o = q.get("o");
  const op = lerOpcoesDiario(o, token);
  const diario = op.diario && o ? { anotacoes: op.anotacoes, de: op.de, ate: op.ate, srcFoto: (f: { id: string }) => `${url.origin}${caminhoFotoClienteDiario(f.id, { relatorio: token }, o)}` } : null;
  const r = await carregarRelatorio({ token }, url.origin, periodoDoRelatorio(q.get("de"), q.get("ate")), new Date(), { diario });
  if (!r) return NextResponse.json({ erro: "Relatório não encontrado. Confira o link com a empresa." }, { status: 404 });
  if (await relatorioObraVencidoNoLink(token)) return respostaPdfIndisponivel(req, "vencido", () => empresaDoToken("relatorioObra", token));
  return respostaPdfArquivo(await gerarPdfRelatorio(r), !q.get("baixar"));
}

export const GET = rotaDoLink(responder);
