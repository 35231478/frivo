import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { exigirPermissao } from "@/lib/permissoes-server";
import { erroDeValidacao } from "@/lib/forms/erros-server";
import { pode } from "@/lib/permissoes";
import { ErroFila, descartarMarcados, lancarMarcados, restaurarMarcados, transformar } from "@/lib/importacoes/servidor";
import { LADOS } from "@/lib/importacoes/lancamentos";
import { MAX_LOTE } from "@/lib/importacoes/fila";

type Params = { params: Promise<{ id: string }> };

/** Sem `ids`, vale para todos do arquivo (o que tem um lançamento só) */
const ids = z.array(z.string().max(50)).max(MAX_LOTE).default([]);
const schema = z.discriminatedUnion("acao", [
  z.object({ acao: z.literal("transformar"), lado: z.enum(LADOS), ids }),
  z.object({ acao: z.literal("lancar"), ids: z.array(z.string().max(50)).min(1).max(MAX_LOTE) }),
  z.object({ acao: z.literal("descartar"), ids }),
  z.object({ acao: z.literal("restaurar"), ids }),
]);

/**
 * POST /api/contas-pagar/importacoes/[id]/lancamentos — os lançamentos marcados de UM arquivo: transformar em receita ou
 * em despesa, lançar, descartar ou restaurar. O que já virou conta não muda. Financeiro › fluxo de caixa (lançar
 * receita pede também contas a receber); documento de outra empresa: 404.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;
  const { id } = await params;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return erroDeValidacao(parsed.error);
  const d = parsed.data;
  const quem = u.id ?? null;
  try {
    if (d.acao === "lancar") return NextResponse.json({ resultados: await lancarMarcados(u.empresaId, quem, id, d.ids, pode(u.permissoes, "financeiro", "contasReceber", u.role)) });
    if (d.acao === "transformar") return NextResponse.json({ alterados: await transformar(u.empresaId, quem, id, d.ids, d.lado) });
    return NextResponse.json({ alterados: await (d.acao === "descartar" ? descartarMarcados : restaurarMarcados)(u.empresaId, quem, id, d.ids) });
  } catch (e) {
    if (e instanceof ErroFila) return NextResponse.json({ erro: e.message }, { status: e.status });
    throw e;
  }
}
