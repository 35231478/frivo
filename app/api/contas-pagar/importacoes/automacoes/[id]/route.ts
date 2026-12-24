import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { excluirAutomacao, salvarAutomacao, schemaAutomacao } from "@/lib/financeiro/conciliacao-server";
import { prisma } from "@/lib/prisma";
import { recusaRegraDeReceita, tipoDaRegra } from "@/lib/importacoes/automacoes-server";

type Params = { params: Promise<{ id: string }> };

/** PUT e DELETE — editar ou excluir uma automação de Importações (a da conciliação não é achada aqui: 404) */
export async function PUT(req: NextRequest, { params }: Params) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const parsed = schemaAutomacao.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const { id } = await params, u = g.session.user!;
  const recusa = recusaRegraDeReceita(u, parsed.data.tipo) ?? recusaRegraDeReceita(u, await tipoDaRegra(u.empresaId, id));
  if (recusa) return recusa;
  const r = await salvarAutomacao({ empresaId: u.empresaId, usuarioId: u.id ?? null, id, dados: parsed.data, escopo: "DOCUMENTO" });
  if (!r.ok) return NextResponse.json({ erro: r.erro, campos: r.campos }, { status: r.status });
  return NextResponse.json({ id: r.id });
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const { id } = await params, u = g.session.user!;
  const recusa = recusaRegraDeReceita(u, await tipoDaRegra(u.empresaId, id));
  if (recusa) return recusa;
  if (!(await excluirAutomacao(u.empresaId, id, prisma, "DOCUMENTO"))) return NextResponse.json({ erro: "Automação não encontrada. Atualize a página." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
