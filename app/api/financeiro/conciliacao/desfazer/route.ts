import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { desfazerPorMovimento } from "@/lib/financeiro/conciliacao-server";

const schema = z.object({ movimento: z.string().min(3).max(80) });

/**
 * POST — Desfazer conciliação pelo extrato (docs/fluxo-extrato/proposta.md, Parte 7): `movimento` é o id da linha do
 * extrato ("r-", "p-", "ts-" ou "te-" e o id). Só da empresa; Financeiro › Fluxo de caixa.
 */
export async function POST(req: NextRequest) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Escolha o lançamento." }, { status: 400 });
  const u = g.session.user!;
  const r = await desfazerPorMovimento({ empresaId: u.empresaId, usuarioId: u.id ?? null, movimento: parsed.data.movimento });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ ok: true });
}
