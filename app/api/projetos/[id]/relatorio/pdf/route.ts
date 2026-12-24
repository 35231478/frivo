import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { periodoDoRelatorio } from "@/lib/projetos/relatorio";
import { carregarRelatorio } from "@/lib/projetos/relatorio-server";
import { gerarPdfRelatorio } from "@/lib/projetos/relatorio-pdf";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";

/**
 * GET ?de=&ate=&diario=1&anotacoes=1&baixar=1 — o relatório da obra em PDF, como o cliente recebe (nunca custos), com o
 * diário de obra do período quando pedido. Pede Projetos › Visualizar (dentro do sistema: sem assinatura).
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("projetos", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const q = new URL(req.url).searchParams;
  const periodo = periodoDoRelatorio(q.get("de"), q.get("ate"));
  const diario = q.get("diario") === "1" ? { anotacoes: q.get("anotacoes") === "1", ...periodo } : null;
  const r = await carregarRelatorio({ empresaId: guard.session.user!.empresaId, projetoId: id }, new URL(req.url).origin, periodo, new Date(), { diario });
  if (!r) return NextResponse.json({ erro: "Obra não encontrada. Atualize a página." }, { status: 404 });
  return respostaPdfArquivo(await gerarPdfRelatorio(r), !q.get("baixar"));
}
