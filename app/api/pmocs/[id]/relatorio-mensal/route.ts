import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { respostaPdf } from "@/lib/pmoc-documento-server";
import { localPedido } from "@/lib/pmoc-local";
import { gerarRelatorioMensal } from "@/lib/pmoc-relatorio-mensal-server";

/**
 * PMOC C4 — o relatório mensal do plano em PDF (?mes=AAAA-MM), gerado na hora (?inline=1 abre no navegador; ?local=<id>, só aquele local).
 * Quem vê o PMOC baixa o relatório; o mesmo PDF vai ao cliente pelo "Enviar ao cliente".
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("pmoc", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const r = await gerarRelatorioMensal({ id, empresaId: guard.session.user!.empresaId }, req.nextUrl.searchParams.get("mes"), new Date(), req.nextUrl.origin, localPedido(req.nextUrl.searchParams.get("local")));
  if (!r.ok) return r.motivo === "PLANO"
    ? NextResponse.json({ erro: "PMOC não encontrado. Atualize a página." }, { status: 404 })
    : NextResponse.json({ erro: "Escolha um mês da vigência do plano, até o mês atual." }, { status: 400 });
  return respostaPdf(r.pdf, req.nextUrl.searchParams.get("inline") === "1");
}
