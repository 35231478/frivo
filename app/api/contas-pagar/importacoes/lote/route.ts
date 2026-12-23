import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { ErroFila, descartar, lancarEmLote, restaurar } from "@/lib/importacoes/servidor";
import { pode } from "@/lib/permissoes";
import { MAX_LOTE } from "@/lib/importacoes/fila";

const schema = z.object({
  acao: z.enum(["lancar", "descartar", "restaurar"]),
  ids: z.array(z.string().max(50)).min(1).max(MAX_LOTE),
});

/**
 * POST /api/contas-pagar/importacoes/lote — a revisão em lote da fila: lançar (todos os lançamentos pendentes de cada arquivo,
 * com o que a leitura e a regra trouxeram; o que falta valor ou vencimento volta com o motivo e não para os outros),
 * descartar ou restaurar.
 * Financeiro › fluxo de caixa; só documentos da empresa da sessão.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const { acao, ids } = parsed.data;
  try {
    if (acao === "lancar") return NextResponse.json({ resultados: await lancarEmLote(u.empresaId, u.id ?? null, ids, pode(u.permissoes, "financeiro", "contasReceber", u.role)) });
    if (acao === "descartar") return NextResponse.json({ alterados: await descartar(u.empresaId, u.id ?? null, ids) });
    return NextResponse.json({ alterados: await restaurar(u.empresaId, ids) });
  } catch (e) {
    if (e instanceof ErroFila) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
