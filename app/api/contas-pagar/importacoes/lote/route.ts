import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { pode } from "@/lib/permissoes";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { semFolhaPara } from "@/lib/financeiro/sigilo-folha-server";
import { ErroFila, descartar, lancarEmLote, restaurar, transformar } from "@/lib/importacoes/servidor";
import { MAX_LOTE_LINHAS } from "@/lib/importacoes/fila";
import { TIPOS_LANCAMENTO } from "@/lib/importacoes/lancamentos";

const schema = z.object({
  acao: z.enum(["lancar", "descartar", "restaurar", "transformar"]),
  /** Transformar em: para receita ou para despesa */
  para: z.enum(TIPOS_LANCAMENTO).optional(),
  ids: z.array(z.string().max(50)).min(1).max(MAX_LOTE_LINHAS),
  /** Lançar: a pessoa já confirmou criar o que tem conta parecida */
  mesmoAssim: z.boolean().optional(),
});

/**
 * POST /api/contas-pagar/importacoes/lote — a revisão em lote da fila: lançar (cada um com o que a leitura e a regra
 * trouxeram; o que falta valor ou vencimento volta com o motivo e não para os outros), descartar, restaurar ou transformar em
 * receita ou despesa.
 * Financeiro › fluxo de caixa; só documentos da empresa da sessão.
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const { acao, ids, para, mesmoAssim } = parsed.data;
  try {
    if (acao === "lancar") return NextResponse.json({ resultados: await lancarEmLote(u.empresaId, u.id ?? null, ids, { mesmoAssim, podeReceber: pode(u.permissoes, "financeiro", "contasReceber", u.role), semFolha: semFolhaPara(u) }) });
    if (acao === "descartar") return NextResponse.json({ alterados: await descartar(u.empresaId, u.id ?? null, ids) });
    if (acao === "transformar") {
      if (!para) return NextResponse.json({ erro: "Escolha receita ou despesa." }, { status: 400 });
      return NextResponse.json({ alterados: await transformar(u.empresaId, ids, para) });
    }
    return NextResponse.json({ alterados: await restaurar(u.empresaId, ids) });
  } catch (e) {
    if (e instanceof ErroFila) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
