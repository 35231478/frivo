import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { diaQueExiste } from "@/lib/validations";
import { pode } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/permissoes-server";
import { contaBancariaParaGravar, respostaRefEmpresa } from "@/lib/ref-empresa";
import { ErroConta, corpoErroConta } from "@/lib/financeiro/parcelas-server";
import { ACOES_LOTE_EXTRATO, MAX_LOTE, motivoPedidoExtratoInvalido, separarPorLista } from "@/lib/financeiro/extrato-acoes";
import { executarLoteExtrato } from "@/lib/financeiro/extrato-lote-server";
import { recusaFolha, recusaFolhaDoPagamento } from "@/lib/financeiro/sigilo-folha-server";

/**
 * Ações em lote do extrato (POST /api/financeiro/extrato/lote, PR F5). A permissão é a do extrato (Fluxo de caixa);
 * as linhas de Contas a receber pedem também a de Contas a receber (sem ela, saem como ignoradas). O pedido é
 * validado uma vez, antes de tocar em qualquer registro. Devolve o que foi feito e o que ficou de fora, com o motivo.
 */
const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida. Confira o dia, o mês e o ano.").refine(diaQueExiste, "Data inválida. Confira o dia, o mês e o ano.");
const schema = z.object({
  acao: z.enum(ACOES_LOTE_EXTRATO),
  linhas: z.array(z.string().min(3).max(50)).min(1, "Nenhum lançamento selecionado").max(MAX_LOTE, `No máximo ${MAX_LOTE} lançamentos por vez.`),
  data: dia.optional().nullable(),
  contaBancariaId: z.string().max(40).optional().nullable(),
  motivo: z.string().trim().max(500).optional().nullable(),
}).strict();

export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "fluxoCaixa");
  if (guard.erro) return guard.resposta;
  const u = guard.session.user!;

  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Pedido inválido. Atualize a página e tente de novo." }, { status: 400 });
  const d = parsed.data;
  const invalido = motivoPedidoExtratoInvalido(d.acao, d);
  if (invalido) return NextResponse.json({ erro: invalido }, { status: 400 });
  const alvos = separarPorLista(d.linhas);
  const folha = (await recusaFolha(u, alvos.pagar)) ?? (await recusaFolhaDoPagamento(u, alvos.pagamentos));
  if (folha) return folha;

  // A conta escolhida precisa ser da empresa e estar ativa
  let contaBancariaId: string | null = null;
  if ((d.acao === "quitar" || d.acao === "conta") && d.contaBancariaId) {
    try { contaBancariaId = (await contaBancariaParaGravar(d.contaBancariaId, u.empresaId)).contaBancariaId ?? null; } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  }

  try {
    const r = await executarLoteExtrato({
      empresaId: u.empresaId, usuarioId: u.id, podeReceber: pode(u.permissoes, "financeiro", "contasReceber", u.role),
      acao: d.acao, linhas: d.linhas, data: d.data ?? null, contaBancariaId, motivo: d.motivo ?? null,
    });
    console.info(JSON.stringify({ evento: "acao_em_lote", quando: new Date().toISOString(), lista: "extrato", acao: d.acao, usuarioId: u.id, empresaId: u.empresaId, pedidas: d.linhas.length, feitas: r.feitas.length, ignoradas: r.ignoradas.length }));
    if (r.quitadas.length) {
      const { enviarConfirmacaoPagamento } = await import("@/lib/email");
      for (const id of r.quitadas) await enviarConfirmacaoPagamento(id).catch(() => {});
    }
    return NextResponse.json({ ok: true, feitas: r.feitas, ignoradas: r.ignoradas });
  } catch (e) {
    if (e instanceof ErroConta) return NextResponse.json(corpoErroConta(e), { status: e.status });
    console.error("[lote extrato]", d.acao, e);
    return NextResponse.json({ erro: "Não foi possível concluir. Confira o extrato e tente de novo." }, { status: 500 });
  }
}
