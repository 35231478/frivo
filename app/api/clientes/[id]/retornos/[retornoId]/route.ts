import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao, erroNoCampo } from "@/lib/forms/erros-server";
import { retornoSchema } from "@/lib/retornos/regras";
import { editarRetorno, excluirRetorno } from "@/lib/retornos/servidor";

type Params = { params: Promise<{ id: string; retornoId: string }> };

/** RETORNO PROGRAMADO: editar (só o em aberto) e excluir. Retorno › gerenciar. Outro cliente ou outra empresa: 404. */
export async function PUT(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("retornos", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { id, retornoId } = await params;
  const u = guard.session.user!;
  const parsed = retornoSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const r = await editarRetorno({ empresaId: u.empresaId, nome: u.name ?? "Usuário" }, id, retornoId, parsed.data);
  if (!r.ok) return r.campo ? erroNoCampo(r.campo, r.erro, r.status) : NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json(r.retorno);
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("retornos", "gerenciar");
  if (guard.erro) return guard.resposta;
  const { id, retornoId } = await params;
  const u = guard.session.user!;
  const r = await excluirRetorno({ empresaId: u.empresaId, nome: u.name ?? "Usuário" }, id, retornoId);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ ok: true });
}
