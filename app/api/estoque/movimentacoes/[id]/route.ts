import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { ErroEstoque } from "@/lib/estoque/servidor";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { edicaoManualSchema, mensagemManual } from "@/lib/estoque/movimentacao-manual";
import { editarManual, excluirManual, NaoEncontrada } from "@/lib/estoque/movimentacao-manual-server";

type Params = { params: Promise<{ id: string }> };

const recusa = (e: unknown) => {
  if (e instanceof NaoEncontrada) return NextResponse.json({ erro: "Movimentação não encontrada. Atualize a página." }, { status: 404 });
  if (e instanceof ErroEstoque) return NextResponse.json({ erro: e.message }, { status: 400 });
  throw e;
};

/**
 * PUT e DELETE /api/estoque/movimentacoes/:id: editar ou excluir uma movimentação MANUAL (Estoque › Gerenciar). A que veio
 * de compra, venda, OS ou inventário é desfeita na origem dela (404 aqui). O saldo acompanha e o antes e o depois ficam
 * em Configurações › Histórico.
 */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("estoque", "gerenciar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const p = edicaoManualSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: mensagemManual(p.error) }, { status: 400 });
  if ((p.data.custo !== undefined || p.data.tipo === "CUSTO_MEDIO") && !usuarioVeCustoDeCompra(u)) return NextResponse.json({ erro: "Mudar o custo precisa da permissão de ver custo de compra." }, { status: 403 });
  try {
    await editarManual({ id: u.id, empresaId: u.empresaId }, (await params).id, p.data);
    return NextResponse.json({ ok: true });
  } catch (e) { return recusa(e); }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("estoque", "gerenciar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  try {
    await excluirManual({ id: u.id, empresaId: u.empresaId }, (await params).id);
    return NextResponse.json({ ok: true });
  } catch (e) { return recusa(e); }
}
