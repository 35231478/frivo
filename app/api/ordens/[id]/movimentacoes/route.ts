import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { escopoBarra } from "@/lib/escopo/proprios-server";
import { movimentacoesDaOs } from "@/lib/os/movimentacoes-server";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/ordens/[id]/movimentacoes → { movimentacoes } — a aba Movimentações da OS (igual ao Field): o que saiu do
 * estoque da empresa para a OS (Depósito) e o que foi carregado no veículo para ela (Inventário). Sem custo: só o
 * produto, a quantidade, o que aconteceu, onde, quem e quando. Quem vê a OS vê a aba.
 */
export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("ordens", "visualizar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const foraDoEscopo = await escopoBarra("ordem", id); // COM-1: "Ver só os próprios" → 404
  if (foraDoEscopo) return foraDoEscopo;
  const movimentacoes = await movimentacoesDaOs(guard.session.user.empresaId, id);
  if (!movimentacoes) return NextResponse.json({ erro: "OS não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json({ movimentacoes }, { headers: { "Cache-Control": "private, no-store" } });
}
