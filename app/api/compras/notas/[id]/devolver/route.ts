import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode, type Permissoes } from "@/lib/permissoes";
import { temModulo } from "@/lib/modulos/servidor";
import { devolucaoFornecedorSchema, mensagemRecebimento } from "@/lib/compras/recebimento";
import { ErroRecebimento } from "@/lib/compras/recebimento-server";
import { devolverNota } from "@/lib/compras/devolucao-nota-server";

/**
 * POST /api/compras/notas/:id/devolver { itens: [{ itemId (o produto), quantidade }], motivo } — a mercadoria da nota lançada
 * volta ao fornecedor: sai do estoque pelo custo da nota e abate as parcelas em aberto. As mesmas permissões de lançar.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const guard = await exigirPermissao("estoque", "gerenciar");
  if (guard.erro) return guard.resposta;
  const user = guard.session.user!;
  if (await temModulo(user.empresaId, "financeiro") && !pode(user.permissoes as Permissoes, "financeiro", "fluxoCaixa", user.role))
    return NextResponse.json({ erro: "Devolver a nota muda a conta a pagar: precisa também de Financeiro › fluxo de caixa." }, { status: 403 });
  const { id } = await params;
  const corpo = devolucaoFornecedorSchema.safeParse(await req.json().catch(() => null));
  if (!corpo.success) return NextResponse.json({ erro: mensagemRecebimento(corpo.error) }, { status: 400 });
  try {
    return NextResponse.json(await devolverNota({ empresaId: user.empresaId, usuarioId: user.id, notaId: id, corpo: corpo.data }));
  } catch (e) {
    if (e instanceof ErroRecebimento) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
