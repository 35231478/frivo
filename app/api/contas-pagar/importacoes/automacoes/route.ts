import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { automacoesDaEmpresa, salvarAutomacao, schemaAutomacao } from "@/lib/financeiro/conciliacao-server";
import { prisma } from "@/lib/prisma";
import { recusaRegraDeReceita } from "@/lib/importacoes/automacoes-server";

/** GET e POST — Importações › Automações: as regras próprias dos documentos (escopo DOCUMENTO), separadas das da conciliação */
export async function GET() {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  return NextResponse.json({ automacoes: await automacoesDaEmpresa(g.session.user!.empresaId, prisma, "DOCUMENTO") });
}

export async function POST(req: NextRequest) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const parsed = schemaAutomacao.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Dados inválidos. Confira os campos e tente de novo." }, { status: 400 });
  const u = g.session.user!;
  const recusa = recusaRegraDeReceita(u, parsed.data.tipo);
  if (recusa) return recusa;
  const r = await salvarAutomacao({ empresaId: u.empresaId, usuarioId: u.id ?? null, dados: parsed.data, escopo: "DOCUMENTO" });
  if (!r.ok) return NextResponse.json({ erro: r.erro, campos: r.campos }, { status: r.status });
  return NextResponse.json({ id: r.id }, { status: 201 });
}
