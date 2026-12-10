import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import { desfazerConciliacao } from "@/lib/financeiro/conciliacao-server";

/**
 * POST — Desvincular (desfazer a conciliação) da linha do banco (docs/fluxo-extrato/proposta.md, Parte 7): a linha
 * volta para as pendentes; o lançamento do Frivo fica. Só da empresa; Financeiro › Fluxo de caixa.
 */
export async function POST(_req: Request, { params }: { params: Promise<{ itemId: string }> }) {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g.resposta;
  const { itemId } = await params;
  const u = g.session.user!;
  const r = await desfazerConciliacao({ empresaId: u.empresaId, usuarioId: u.id ?? null, itemId });
  if (!r.ok) return NextResponse.json({ erro: r.erro }, { status: r.status });
  return NextResponse.json({ ok: true });
}
