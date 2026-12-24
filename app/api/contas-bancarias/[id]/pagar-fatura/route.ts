import { NextRequest, NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { pagarFaturaSchema } from "@/lib/financeiro/fatura-cartao";
import { pagarFatura } from "@/lib/financeiro/fatura-cartao-server";

/**
 * Cobrança C7 — POST: pagar a fatura do cartão `id` (uma transferência da conta escolhida para o cartão, ligada à
 * fatura). Corpo: mes ("AAAA-MM", a fatura), contaOrigemId, data, valor. A permissão é a da transferência (Financeiro ›
 * Fluxo de caixa). Só o cartão e as contas da empresa de quem chama.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const corpo = await req.json().catch(() => ({}));
  const parsed = pagarFaturaSchema.safeParse(corpo);
  if (!parsed.success) return erroDeValidacao(parsed.error, parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.");
  const u = g.session.user!;
  const r = await pagarFatura(u.empresaId, u.id ?? null, (await ctx.params).id, parsed.data, undefined, undefined, corpo?.confirmarRepetida !== true);
  if (!r.ok) return NextResponse.json({ erro: r.erro, campos: r.campos, ...(r.repetida && { repetida: true }) }, { status: r.status });
  return NextResponse.json({ id: r.id }, { status: 201 });
}
