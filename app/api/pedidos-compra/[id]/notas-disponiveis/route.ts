import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { prisma } from "@/lib/prisma";
import { notasDisponiveis } from "@/lib/compras/notas-disponiveis-server";
import { compraJaLancada, notasParaCompraLancada } from "@/lib/compras/nota-na-compra-lancada-server";

/**
 * As notas que podem ser vinculadas a esta compra: do mesmo fornecedor, já lançadas e ainda sem pedido. O vínculo é o de
 * sempre (POST /api/compras/notas/:id/vinculos). Na compra já lançada, também as notas por lançar. Compras › gerenciar;
 * empresa da sessão.
 */
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("compras", "gerenciar");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const pedido = await prisma.pedidoCompraInterno.findFirst({ where: { id, empresaId }, select: { fornecedorId: true } });
  if (!pedido) return NextResponse.json({ erro: "Registro não encontrado. Atualize a página." }, { status: 404 });
  if (pedido.fornecedorId && await compraJaLancada(empresaId, id)) return NextResponse.json(await notasParaCompraLancada(empresaId, pedido.fornecedorId));
  return NextResponse.json(pedido.fornecedorId ? await notasDisponiveis(empresaId, pedido.fornecedorId) : []);
}
