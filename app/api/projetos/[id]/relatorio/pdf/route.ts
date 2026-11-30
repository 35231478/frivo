import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { periodoDoRelatorio } from "@/lib/projetos/relatorio";
import { carregarRelatorio } from "@/lib/projetos/relatorio-server";
import { gerarPdfRelatorio } from "@/lib/projetos/relatorio-pdf";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";

/** GET ?de=&ate=&baixar=1 — o relatório da obra em PDF, como o cliente recebe (nunca custos). Pede Projetos › Visualizar. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("projetos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const q = new URL(req.url).searchParams;
  const r = await carregarRelatorio({ empresaId: guard.session.user!.empresaId, projetoId: id }, new URL(req.url).origin, periodoDoRelatorio(q.get("de"), q.get("ate")));
  if (!r) return NextResponse.json({ erro: "Projeto não encontrado." }, { status: 404 });
  return respostaPdfArquivo(await gerarPdfRelatorio(r), !q.get("baixar"));
}
