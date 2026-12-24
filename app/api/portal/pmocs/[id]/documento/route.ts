import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { localPedido } from "@/lib/pmoc-local";
import { gerarDocumento, respostaPdf } from "@/lib/pmoc-documento-server";
import { ondeDocumentoDoPortal } from "@/lib/pmoc-portal-server";
import { guardaPortalDocumentos } from "@/lib/pmoc-portal-rotas";

/**
 * GET — PMOC PR C (C1): o documento do plano (PDF, gerado na hora) para o cliente no portal. Só o plano PUBLICADO e
 * ativo do cliente da sessão; o de outro cliente, o rascunho e o inativo dão 404. ?inline=1 abre no navegador.
 * ?local=<id>: só os equipamentos e registros daquele local. O Usuário de local recebe só os locais dele, mesmo sem pedir
 * (como no relatório mensal); o plano ainda sem equipamento abre inteiro.
 * D-21: o Usuário de local abre também o plano de outro local que cobre equipamentos do local dele.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await guardaPortalDocumentos();
  if (g.resposta) return g.resposta;
  const { id } = await params, local = localPedido(req.nextUrl.searchParams.get("local"));
  if (local && g.locais && !g.locais.includes(local)) return NextResponse.json({ erro: "Plano não encontrado. Atualize a página." }, { status: 404 });
  const p = await prisma.pmoc.findFirst({ where: { id, ...ondeDocumentoDoPortal(g.empresaId, g.clienteId, new Date(), g.locais) }, select: { id: true, _count: { select: { equipamentos: true } } } });
  if (!p) return NextResponse.json({ erro: "Plano não encontrado. Atualize a página." }, { status: 404 });
  const pdf = await gerarDocumento({ id: p.id, empresaId: g.empresaId }, new Date(), req.nextUrl.origin, local ?? (p._count.equipamentos ? g.locais : null)); // os números de OS abrem o relatório delas
  if (!pdf) return NextResponse.json({ erro: "Plano não encontrado. Atualize a página." }, { status: 404 });
  return respostaPdf(pdf, req.nextUrl.searchParams.get("inline") === "1");
}
