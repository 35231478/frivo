import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { transferenciaSchema } from "@/lib/financeiro/transferencias";
import { editarTransferencia, excluirTransferencia, transferenciaParaEditar } from "@/lib/financeiro/transferencias-server";

/**
 * Uma transferência entre contas (docs/fluxo-extrato/proposta.md, Parte 3): ver para editar, editar e excluir. Só a
 * da empresa de quem chama (a de outra empresa responde 404). Permissão: Financeiro › Fluxo de caixa.
 */
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const t = await transferenciaParaEditar(g.session.user!.empresaId, (await ctx.params).id);
  if (!t) return NextResponse.json({ erro: "Transferência não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json(t);
}

export async function PUT(req: NextRequest, ctx: Ctx) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const parsed = transferenciaSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const u = g.session.user!;
  const r = await editarTransferencia(u.empresaId, (await ctx.params).id, parsed.data, undefined, undefined, u.id ?? null);
  if (!r.ok) return NextResponse.json({ erro: r.erro, campos: r.campos }, { status: r.status });
  return NextResponse.json({ id: r.id });
}

/** Excluir guarda quem e quando: a transferência sai de todas as somas e fica no histórico */
export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const u = g.session.user!;
  const r = await excluirTransferencia(u.empresaId, (await ctx.params).id, u.id ?? null);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ ok: true });
}
