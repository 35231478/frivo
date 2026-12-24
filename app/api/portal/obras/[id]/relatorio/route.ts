import { NextRequest, NextResponse } from "next/server";
import { guardaPortalObras, obraDoPortal, portalVeFinanceiroDoRelatorio } from "@/lib/projetos/portal-server";
import { carregarRelatorio } from "@/lib/projetos/relatorio-server";
import { gerarPdfRelatorio } from "@/lib/projetos/relatorio-pdf";
import { periodoDoRelatorio } from "@/lib/projetos/relatorio";
import { respostaPdfArquivo } from "@/lib/pdf/resposta";

/**
 * GET ?de=&ate=&baixar=1 — o relatório geral da obra em PDF, pelo portal: só a obra do cliente da sessão, visível no
 * portal, com "Ver histórico de OS". As medições, só com a opção da obra e "Ver financeiro" e "Ver valores". Nunca custos.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guardaPortalObras();
  if (g.resposta) return g.resposta;
  const { id } = await params;
  const origem = new URL(req.url).origin;
  if (!(await obraDoPortal(g.acesso, id, origem))) return NextResponse.json({ erro: "Obra não encontrada. Atualize a página." }, { status: 404 });
  const q = new URL(req.url).searchParams;
  const r = await carregarRelatorio({ empresaId: g.acesso.empresaId, projetoId: id }, origem, periodoDoRelatorio(q.get("de"), q.get("ate")), new Date(),
    { semFinanceiro: !portalVeFinanceiroDoRelatorio(g.acesso) });
  if (!r) return NextResponse.json({ erro: "Obra não encontrada. Atualize a página." }, { status: 404 });
  return respostaPdfArquivo(await gerarPdfRelatorio(r), !q.get("baixar"));
}
