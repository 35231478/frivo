import { NextRequest, NextResponse } from "next/server";
import { periodoDoRelatorio } from "@/lib/projetos/relatorio";
import { carregarRelatorio } from "@/lib/projetos/relatorio-server";
import { gerarPdfRelatorio } from "@/lib/projetos/relatorio-pdf";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";

/** GET ?de=&ate=&baixar=1 — o relatório da obra em PDF, pelo link público (só com o token). Nunca custos. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const q = new URL(req.url).searchParams;
  const r = await carregarRelatorio({ token }, new URL(req.url).origin, periodoDoRelatorio(q.get("de"), q.get("ate")));
  if (!r) return NextResponse.json({ erro: "Relatório não encontrado." }, { status: 404 });
  return respostaPdfArquivo(await gerarPdfRelatorio(r), !q.get("baixar"));
}
