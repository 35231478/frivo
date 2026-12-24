import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { prisma } from "@/lib/prisma";
import { futurasParaRecolocar, recolocarEquipamentoNasFuturas, textoRecolocacao } from "@/lib/pmoc-futuras-server";

/**
 * D-18 (decisão do Edione, 22/12): reativar o equipamento pergunta, com a caixa já marcada, "Recolocar nas OS futuras do
 * plano" com a quantidade. GET = a quantidade (a pergunta); POST = recoloca (o equipamento já precisa estar ativo).
 * Mesma permissão do Reativar: "Equipamentos › Editar".
 */
type Params = { params: Promise<{ id: string }> };

async function doEquipamento(id: string, empresaId: string) {
  return prisma.equipamento.findFirst({ where: { id, empresaId }, select: { id: true, ativo: true } });
}

export async function GET(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("equipamentos", "editar");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user!.empresaId;
  if (!(await doEquipamento(id, empresaId))) return NextResponse.json({ erro: "Equipamento não encontrado. Atualize a página." }, { status: 404 });
  const planos = await futurasParaRecolocar(id, empresaId);
  return NextResponse.json({ planos, total: planos.reduce((s, p) => s + p.n, 0) });
}

export async function POST(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("equipamentos", "editar");
  if (guard.erro) return guard.resposta;
  const { session } = guard;
  const { id } = await params;
  const empresaId = session.user!.empresaId;
  const e = await doEquipamento(id, empresaId);
  if (!e) return NextResponse.json({ erro: "Equipamento não encontrado. Atualize a página." }, { status: 404 });
  if (!e.ativo) return NextResponse.json({ erro: "Reative o equipamento antes de recolocá-lo nas OS futuras." }, { status: 409 });
  const planos = await recolocarEquipamentoNasFuturas(id, {
    empresaId, usuarioId: session.user!.id, podeCancelarOs: pode(session.user!.permissoes, "ordens", "excluir", session.user!.role),
  });
  return NextResponse.json({ planos, total: planos.reduce((s, p) => s + p.n, 0), pmoc: textoRecolocacao(planos) });
}
