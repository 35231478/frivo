import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { conciliar } from "@/lib/financeiro/conciliacao-server";

const schema = z.object({ chave: z.string().min(3).max(80) });

/**
 * POST — Conciliar a linha do banco com o lançamento do Frivo (docs/fluxo-extrato/proposta.md, Parte 7). Corpo:
 * `chave` do par ("r:", "p:", "t:", "cr:" ou "cp:" e o id). Só da empresa; Financeiro › Fluxo de caixa.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ itemId: string }> }) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Escolha o lançamento do Frivo." }, { status: 400 });
  const { itemId } = await params;
  const u = g.session.user!;
  const r = await conciliar({ empresaId: u.empresaId, usuarioId: u.id ?? null, itemId, chave: parsed.data.chave });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ ok: true });
}
