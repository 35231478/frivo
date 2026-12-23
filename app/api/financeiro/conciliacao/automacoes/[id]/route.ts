import { NextRequest, NextResponse } from "next/server";
import { exigirConciliar } from "@/lib/financeiro/conciliacao-permissao-server";
import { excluirAutomacao, salvarAutomacao, schemaAutomacao } from "@/lib/financeiro/conciliacao-server";

/** PUT e DELETE — editar ou excluir uma automação da empresa (docs/fluxo-extrato/proposta.md, Parte 7) */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirConciliar();
  if (g.erro) return g.resposta;
  const parsed = schemaAutomacao.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { id } = await params;
  const u = g.session.user!;
  const r = await salvarAutomacao({ empresaId: u.empresaId, usuarioId: u.id ?? null, id, dados: parsed.data });
  if (!r.ok) return NextResponse.json({ erro: r.erro, campos: r.campos }, { status: r.status });
  return NextResponse.json({ id: r.id });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await exigirConciliar();
  if (g.erro) return g.resposta;
  const { id } = await params;
  if (!(await excluirAutomacao(g.session.user!.empresaId, id))) return NextResponse.json({ erro: "Automação não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
