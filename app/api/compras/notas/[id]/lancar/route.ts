import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { podeLancarNotaDeCompra } from "@/lib/compras/lancar-acesso";
import { ErroRefEmpresa } from "@/lib/ref-empresa";
import { temModulo } from "@/lib/modulos/servidor";
import { ErroEstoque } from "@/lib/estoque/servidor";
import { ErroNota, lancarNota } from "@/lib/compras/notas";
import { avisarSolicitanteNf, ErroConciliacao } from "@/lib/compras/conciliacao-server";
import { lancarSchema, mensagemZod } from "@/lib/compras/validacao";
import { excluirCompraDaNota } from "@/lib/compras/compra-com-nota-server";
import { ErroRecebimento } from "@/lib/compras/recebimento-server";

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/compras/notas/:id/lancar { itens?, pedidoCompraId?, financeiro? } — entrada no estoque + contas a pagar,
 * numa transação só. Precisa de Estoque › gerenciar (entrada) E Compras › Lançar notas de compra ou Financeiro › Fluxo de caixa (gera conta a pagar) —
 * esta só com o módulo Financeiro ligado (desligado, a nota entra sem conta a pagar).
 * Preço de venda definido na linha: só é aplicado por quem tem Configurações › gerenciar.
 * Pedido de compra: o escolhido (Compras › gerenciar) ou o idêntico (sozinho) é vinculado item a item;
 * o solicitante do pedido é avisado (sino + e-mail).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("estoque", "gerenciar");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  // Financeiro desligado: lançar não gera conta a pagar (lib/compras/notas), então a permissão do
  // financeiro não é pedida — a matriz de Perfis nem a mostra, e a entrada no estoque não pode travar.
  if (await temModulo(user.empresaId, "financeiro") && !podeLancarNotaDeCompra(user.permissoes as Permissoes, user.role))
    return NextResponse.json({ erro: "Lançar a nota gera conta a pagar: precisa também de Compras › Lançar notas de compra." }, { status: 403 });
  const { id } = await params;
  const parsed = lancarSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: mensagemZod(parsed.error) }, { status: 400 });
  try {
    const r = await lancarNota({
      empresaId: user.empresaId, usuarioId: user.id, notaId: id, escolhas: parsed.data.itens ?? [], pedidoCompraId: parsed.data.pedidoCompraId ?? null,
      financeiro: parsed.data.financeiro, podePrecificar: pode(user.permissoes as Permissoes, "configuracoes", "gerenciar", user.role),
      podeVincularPedido: pode(user.permissoes as Permissoes, "compras", "gerenciar", user.role),
    });
    if (r.vinculoPedido?.criados) await avisarSolicitanteNf(r.vinculoPedido.pedidoId, id);
    return NextResponse.json(r, { status: 201 });
  } catch (e) {
    if (e instanceof ErroNota) return NextResponse.json({ erro: e.message, ...e.extra }, { status: e.status });
    if (e instanceof ErroConciliacao) return NextResponse.json({ erro: e.message }, { status: e.status });
    if (e instanceof ErroEstoque || e instanceof ErroRefEmpresa) return NextResponse.json({ erro: e.message }, { status: 400 });
    throw e;
  }
}

/**
 * DELETE /api/compras/notas/:id/lancar — o Excluir da lista de Compras na nota sem pedido: desfaz a entrada no estoque e
 * as contas em aberto, e a nota volta a ficar por lançar. Compras › gerenciar, o mesmo do Excluir da compra com nota.
 */
export async function DELETE(_: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("compras", "gerenciar");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  try {
    await excluirCompraDaNota({ empresaId: user.empresaId, usuarioId: user.id, notaId: (await params).id });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ErroRecebimento) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
