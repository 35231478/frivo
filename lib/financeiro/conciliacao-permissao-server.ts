import { NextResponse } from "next/server";
import { exigirPermissao } from "@/lib/permissoes-server";
import type { Permissoes } from "@/lib/permissoes";
import { SEM_PERMISSAO_CONCILIAR, podeConciliar } from "@/lib/financeiro/conciliacao-permissao";

/**
 * O guarda das rotas da conciliação que GRAVAM (Conciliação PR5): Financeiro › Fluxo de caixa (com o módulo ligado,
 * como antes) e Financeiro › Conciliar extrato. As que só leem continuam no Fluxo de caixa.
 */
export async function exigirConciliar() {
  const g = await exigirPermissao("financeiro", "fluxoCaixa");
  if (g.erro) return g;
  const u = g.session.user!;
  if (!podeConciliar(u.permissoes as Permissoes, u.role)) {
    return { erro: true as const, resposta: NextResponse.json({ erro: SEM_PERMISSAO_CONCILIAR }, { status: 403 }) };
  }
  return g;
}
