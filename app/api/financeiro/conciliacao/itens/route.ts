import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirConciliar } from "@/lib/financeiro/conciliacao-permissao-server";
import { arquivarItens, restaurarItens } from "@/lib/financeiro/conciliacao-server";

const schema = z.object({ acao: z.enum(["arquivar", "restaurar"]), ids: z.array(z.string().max(40)).min(1).max(500) });

/**
 * POST — Arquivar linhas pendentes ou Restaurar linhas arquivadas (docs/fluxo-extrato/proposta.md, Parte 7).
 * Linha do banco não se exclui: fica arquivada. Só as linhas da empresa; Financeiro › Fluxo de caixa e Conciliar extrato. Devolve quantas mudaram.
 */
export async function POST(req: NextRequest) {
  const g = await exigirConciliar();
  if (g.erro) return g.resposta;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: "Escolha os lançamentos do banco." }, { status: 400 });
  const u = g.session.user!;
  const { acao, ids } = parsed.data;
  const feitos = acao === "arquivar" ? await arquivarItens(u.empresaId, u.id ?? null, ids) : await restaurarItens(u.empresaId, ids);
  if (!feitos) return NextResponse.json({ erro: "Nenhum lançamento do banco mudou: a lista já estava diferente. Atualize a página." }, { status: 409 });
  return NextResponse.json({ feitos });
}
