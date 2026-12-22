import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirConciliar } from "@/lib/financeiro/conciliacao-permissao-server";
import { poderesDeLancar } from "@/lib/financeiro/conciliacao-permissao";
import { conciliarLote } from "@/lib/financeiro/conciliacao-server";

const schema = z.object({ pares: z.array(z.object({ itemId: z.string().min(1).max(40), chave: z.string().min(3).max(80) })).min(1).max(200) });

/**
 * POST — Conciliar em lote os pares selecionados (docs/fluxo-extrato/proposta.md, Parte 7). Cada par na sua
 * transação; devolve os feitos e os que não deram, com o motivo. Só da empresa; Financeiro › Fluxo de caixa e Conciliar extrato.
 */
export async function POST(req: NextRequest) {
  const g = await exigirConciliar();
  if (g.erro) return g.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Escolha os lançamentos do banco." }, { status: 400 });
  const u = g.session.user!;
  return NextResponse.json(await conciliarLote({ empresaId: u.empresaId, usuarioId: u.id ?? null, pares: parsed.data.pares, ...poderesDeLancar(u) }));
}
