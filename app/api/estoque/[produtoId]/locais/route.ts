import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { custosMedios } from "@/lib/estoque/custo";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { saldosPorLocal } from "@/lib/estoque/locais-server";

/** GET /api/estoque/:produtoId/locais → o saldo do produto em cada local e, para quem vê custo, o custo médio (Estoque › Visualizar) */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ produtoId: string }> }) {
  const guard = await exigirPermissao("estoque", "visualizar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const p = await prisma.produto.findFirst({ where: { id: (await params).produtoId, empresaId: u.empresaId }, select: { id: true, unidade: true, controlaEstoque: true } });
  if (!p) return NextResponse.json({ erro: "Produto não encontrado. Atualize a página." }, { status: 404 });
  const [saldos, custos] = await Promise.all([saldosPorLocal(u.empresaId, [p.id]), usuarioVeCustoDeCompra(u) ? custosMedios(u.empresaId, [p.id]) : null]);
  return NextResponse.json({ unidade: p.unidade, controlaEstoque: p.controlaEstoque, locais: saldos.get(p.id) ?? [], ...(custos && { custoMedio: custos.get(p.id) ?? null }) }, { headers: { "Cache-Control": "private, no-store" } });
}
