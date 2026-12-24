import { NextRequest, NextResponse } from "next/server";
import { alterarPersonalizado, excluirPersonalizado, listarPersonalizados, quemPersonaliza } from "@/lib/financeiro/relatorios-personalizados-server";
import { schemaAlterarPersonalizado } from "@/lib/financeiro/relatorios-personalizados";

type Params = { params: Promise<{ id: string }> };

/** GET — o personalizado aberto na tela: o nome e se a pessoa pode alterar. Só o da empresa e de um relatório que ela abre. */
export async function GET(_: NextRequest, { params }: Params) {
  const q = await quemPersonaliza();
  if (q.resposta) return q.resposta;
  const { id } = await params;
  const l = (await listarPersonalizados(q.u)).find((x) => x.id === id);
  if (!l) return NextResponse.json({ erro: "Relatório não encontrado. Atualize a página." }, { status: 404 });
  return NextResponse.json({ personalizado: { id: l.id, nome: l.nome, periodoAtual: l.periodoAtual, podeAlterar: l.podeAlterar } });
}

/** PATCH — renomear e/ou trocar os filtros: { nome?, url?, periodoAtual? }. Quem criou ou o administrador. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const q = await quemPersonaliza();
  if (q.resposta) return q.resposta;
  const p = schemaAlterarPersonalizado.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ erro: p.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const r = await alterarPersonalizado(q.u, (await params).id, p.data);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ ok: true });
}

/** DELETE — tira o relatório personalizado (o relatório de base não muda). Quem criou ou o administrador. */
export async function DELETE(_: NextRequest, { params }: Params) {
  const q = await quemPersonaliza();
  if (q.resposta) return q.resposta;
  const r = await excluirPersonalizado(q.u, (await params).id);
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ ok: true });
}
