import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao, exigirModuloNaApi } from "@/lib/permissoes-server";
import { recorrenciaSchema } from "@/lib/compras/recorrencia";
import { ErroRecorrencia, excluirRecorrencia, salvarRecorrencia } from "@/lib/compras/recorrencia-server";
import { fornecedorAoGravar, prepararEscolha } from "@/lib/clientes/escolha-server";

/** Frente F, item 3: edita o pedido recorrente (Compras › Gerenciar). Os pedidos já gerados não mudam. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { erro, resposta, session } = await exigirPermissao("compras", "gerenciar");
  if (erro) return resposta;
  const u = session.user;
  const semModulo = await exigirModuloNaApi(u.empresaId, "compras");
  if (semModulo) return semModulo;
  const { id } = await params;
  const p = recorrenciaSchema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  // Cadastro único, fase 2: quem é só Cliente vem com prefixo; confere sem gravar e marca ao gravar a regra
  const escolha = await prepararEscolha(u, "fornecedor", p.data.fornecedorId, "fornecedorId");
  if (!escolha.ok) return escolha.resposta;
  try {
    return NextResponse.json(await salvarRecorrencia(u.empresaId, u.id, { ...p.data, fornecedorId: escolha.marca ? null : p.data.fornecedorId }, id, escolha.marca ? fornecedorAoGravar(escolha.gravar) : undefined));
  } catch (e) {
    if (e instanceof ErroRecorrencia) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}

/** Exclui o pedido recorrente (Compras › Gerenciar): para de repetir. Os pedidos já gerados continuam. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { erro, resposta, session } = await exigirPermissao("compras", "gerenciar");
  if (erro) return resposta;
  const semModulo = await exigirModuloNaApi(session.user.empresaId, "compras");
  if (semModulo) return semModulo;
  try {
    await excluirRecorrencia(session.user.empresaId, (await params).id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof ErroRecorrencia) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
