import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { exigirConciliar } from "@/lib/financeiro/conciliacao-permissao-server";
import { automacoesDaEmpresa, salvarAutomacao, schemaAutomacao } from "@/lib/financeiro/conciliacao-server";

/** GET e POST — Configurar conciliação › Automações da empresa (docs/fluxo-extrato/proposta.md, Parte 7) */
export async function GET() {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  return NextResponse.json({ automacoes: await automacoesDaEmpresa(g.session.user!.empresaId) });
}

export async function POST(req: NextRequest) {
  const g = await exigirConciliar();
  if (g.erro) return g.resposta;
  const parsed = schemaAutomacao.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const u = g.session.user!;
  const r = await salvarAutomacao({ empresaId: u.empresaId, usuarioId: u.id ?? null, dados: parsed.data });
  if (!r.ok) return NextResponse.json({ erro: r.erro, campos: r.campos }, { status: r.status });
  return NextResponse.json({ id: r.id }, { status: 201 });
}
