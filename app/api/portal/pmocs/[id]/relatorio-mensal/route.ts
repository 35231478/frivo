import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { respostaPdf } from "@/lib/pmoc-documento-server";
import { localPedido } from "@/lib/pmoc-local";
import { gerarRelatorioMensal } from "@/lib/pmoc-relatorio-mensal-server";
import { ondePlanoDoPortal } from "@/lib/pmoc-portal-server";
import { guardaPortalDocumentos } from "@/lib/pmoc-portal-rotas";

/**
 * GET — Fiscalização (22/12): o relatório mensal do PMOC (?mes=AAAA-MM) para o cliente no portal, o mesmo PDF que o
 * escritório baixa e envia: as manutenções do mês por equipamento, as ocorrências, as pendências e as assinaturas.
 * Só o plano PUBLICADO e ativo do cliente da sessão (o de outro local dá 404 ao Usuário de local). ?inline=1 abre no navegador.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guardaPortalDocumentos();
  if (g.resposta) return g.resposta;
  const { id } = await params, local = localPedido(req.nextUrl.searchParams.get("local"));
  // O Usuário de local recebe o registro só dos locais dele, também no plano que cobre outros
  if (local && g.locais && !g.locais.includes(local)) return NextResponse.json({ erro: "Plano não encontrado. Atualize a página." }, { status: 404 });
  const p = await prisma.pmoc.findFirst({ where: { id, ...ondePlanoDoPortal(g.empresaId, g.clienteId, new Date(), g.locais) }, select: { id: true, _count: { select: { equipamentos: true } } } });
  if (!p) return NextResponse.json({ erro: "Plano não encontrado. Atualize a página." }, { status: 404 });
  const r = await gerarRelatorioMensal({ id: p.id, empresaId: g.empresaId }, req.nextUrl.searchParams.get("mes"), new Date(), req.nextUrl.origin,
    local ?? (p._count.equipamentos ? g.locais : null)); // plano sem equipamento: não há o que recortar, e o local é o do contato (como no documento)
  if (!r.ok) return r.motivo === "PLANO"
    ? NextResponse.json({ erro: "Plano não encontrado. Atualize a página." }, { status: 404 })
    : NextResponse.json({ erro: "Escolha um mês da vigência do plano, até o mês atual." }, { status: 400 });
  return respostaPdf(r.pdf, req.nextUrl.searchParams.get("inline") === "1");
}
