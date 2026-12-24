import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { excluirCliente, historicoDosClientes } from "@/lib/clientes/exclusao-server";
import { prisma } from "@/lib/prisma";

/**
 * Excluir cliente (Frente F, item 5): só o cadastro sem nenhum histórico; com histórico, só Inativar (DELETE
 * /api/clientes/[id]). Clientes › Excluir, como o Inativar. Cliente de outra empresa: 404.
 *  - GET: pode excluir? { excluivel, historico }
 *  - DELETE: exclui de vez (409 com o histórico, se apareceu algum)
 */
type Params = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("clientes", "excluir");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const { id } = await params;
  const c = await prisma.cliente.findFirst({ where: { id, empresaId }, select: { id: true } });
  if (!c) return NextResponse.json({ erro: "Cliente não encontrado. Atualize a página." }, { status: 404 });
  const historico = (await historicoDosClientes(empresaId, [id])).get(id) ?? [];
  return NextResponse.json({ excluivel: historico.length === 0, historico });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("clientes", "excluir");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const r = await excluirCliente(guard.session.user!.empresaId, id);
  if (!r.ok) return NextResponse.json({ erro: r.erro, historico: r.historico ?? [] }, { status: r.status });
  return NextResponse.json({ ok: true, nome: r.nome });
}
