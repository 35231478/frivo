import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { transferenciaSchema } from "@/lib/financeiro/transferencias";
import { criarTransferencia } from "@/lib/financeiro/transferencias-server";

/**
 * POST — nova transferência entre contas da empresa (docs/fluxo-extrato/proposta.md, Parte 3). A permissão do
 * extrato e do fluxo (Financeiro › Fluxo de caixa). Corpo: contaOrigemId, contaDestinoId, descricao, data, valor.
 */
export async function POST(req: NextRequest) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const parsed = transferenciaSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos");
  const u = g.session.user!;
  const r = await criarTransferencia(u.empresaId, u.id ?? null, parsed.data);
  if (!r.ok) return NextResponse.json({ erro: r.erro, campos: r.campos }, { status: r.status });
  return NextResponse.json({ id: r.id }, { status: 201 });
}
