import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { usuarioVeCustoDeCompra } from "@/lib/estoque/custo-acesso";
import { edicaoLoteSchema } from "@/lib/estoque/edicao-lote";
import { editarEmLote } from "@/lib/estoque/edicao-lote-server";
import { ErroEstoque } from "@/lib/estoque/servidor";

/**
 * POST /api/estoque/edicao-lote: a edição na lista da Situação de estoque (Estoque › Gerenciar), tudo ou nada.
 *   { localId?, itens: [{ produtoId, visto, saldo?, custo? }] } → 200 { produtos }
 * O custo pede também a permissão de ver custo de compra. Empresa e pessoa vêm da sessão.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("estoque", "gerenciar");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const p = edicaoLoteSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  if (p.data.itens.some((i) => i.custo !== undefined) && !usuarioVeCustoDeCompra(u))
    return NextResponse.json({ erro: "Ajustar o custo médio precisa da permissão de ver custo de compra." }, { status: 403 });
  try {
    return NextResponse.json(await editarEmLote({ id: u.id, empresaId: u.empresaId }, p.data));
  } catch (e) {
    if (e instanceof ErroEstoque) return NextResponse.json({ erro: e.message }, { status: 400 });
    throw e;
  }
}
