import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { diaQueExiste, temCentavo } from "@/lib/validations";
import type { Acao } from "@/lib/permissoes";
import { exigirPermissao } from "@/lib/permissoes-server";
import { contaBancariaParaGravar, respostaRefEmpresa } from "@/lib/ref-empresa";
import { ACOES_APROVACAO, ACOES_DA_LISTA, ACOES_LOTE, CAMPOS_DA_LISTA, CAMPOS_DATA, MAX_DIAS, MAX_LOTE, MAX_VALOR, motivoPedidoInvalido, type TipoLista } from "@/lib/financeiro/acoes-lote";
import { executarLotePagar, executarLoteReceber, type PedidoLote, type ResultadoLote } from "@/lib/financeiro/lote-server";
import { recusaFolha } from "@/lib/financeiro/sigilo-folha-server";

/**
 * Rota das ações em lote (POST /api/contas-receber/lote e /api/contas-pagar/lote): a MESMA permissão
 * da ação individual de cada lista, o pedido validado uma vez (nada toca o banco se o formulário
 * estiver errado) e a execução numa transação só. Devolve o que foi feito e o que foi ignorado com o
 * motivo; se a transação cair, nada foi feito e a resposta diz isso.
 * Cada lista aceita só as ações dela (ACOES_DA_LISTA): o "agendado" só no pagar (P7), o "Download de cobrança" só no
 * receber, com rota própria (devolve o PDF): /api/contas-receber/lote/cobranca; o "Emitir boletos" também (chama o
 * banco conta a conta, fora de uma transação só): /api/contas-receber/lote/boletos.
 */
const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida").refine(diaQueExiste, "Data inválida");
const schema = z.object({
  acao: z.enum(ACOES_LOTE),
  ids: z.array(z.string().min(1).max(40)).min(1, "Nenhuma conta selecionada").max(MAX_LOTE, `No máximo ${MAX_LOTE} contas por vez.`),
  data: dia.optional().nullable(),
  formaPagamento: z.enum(["BOLETO", "PIX", "TRANSFERENCIA", "DINHEIRO", "CARTAO", "CHEQUE"]).optional().nullable(),
  contaBancariaId: z.string().max(40).optional().nullable(),
  banco: z.string().max(120).optional().nullable(),
  /** Definir como pago: os juros e a multa de cada conta (id → R$) */
  encargos: z.record(z.string().min(1).max(40), z.number().min(0).max(MAX_VALOR).refine((v) => v === 0 || temCentavo(v), "Juros ou multa inválido.")).optional().nullable(),
  vencimento: z.discriminatedUnion("modo", [
    z.object({ modo: z.literal("datas"), vencimento: dia.optional().nullable(), previsao: dia.optional().nullable() }),
    z.object({ modo: z.literal("data"), data: dia, campo: z.enum(CAMPOS_DATA).optional() }),
    z.object({ modo: z.literal("dias"), dias: z.number().int().min(-MAX_DIAS).max(MAX_DIAS), campo: z.enum(CAMPOS_DATA).optional() }),
  ]).optional().nullable(),
  motivo: z.string().trim().max(500).optional().nullable(),
  /** Alterar valor */
  valor: z.number().positive().max(MAX_VALOR).refine(temCentavo, "Valor deve ser maior que zero").optional().nullable(),
}).strict();

const PERMISSAO: Record<TipoLista, Acao> = { receber: "contasReceber", pagar: "fluxoCaixa" };

export async function rotaLote(req: NextRequest, tipo: TipoLista) {
  const corpo = await req.json().catch(() => null);
  // Aprovar e recusar têm permissão própria: quem aprova não precisa poder pagar, e quem paga não aprova só por isso
  const decide = tipo === "pagar" && (ACOES_APROVACAO as readonly unknown[]).includes(corpo?.acao);
  const guard = await exigirPermissao("financeiro", decide ? "aprovarPagamento" : PERMISSAO[tipo]);
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const usuarioId = guard.session.user!.id;

  const parsed = schema.safeParse(corpo);
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Pedido inválido. Atualize a página e tente de novo.", detalhes: parsed.error.flatten() }, { status: 400 });
  const d = parsed.data;
  const folha = tipo === "pagar" ? await recusaFolha(guard.session.user!, d.ids) : null;
  if (folha) return folha;
  // A ação que a lista não tem e o campo de data que ela não tem ("os dois" só no pagar): pedido inválido
  if (d.acao === "cobranca" || d.acao === "boletos" || !(decide || ACOES_DA_LISTA[tipo].includes(d.acao))) return NextResponse.json({ erro: "Ação inválida para esta lista." }, { status: 400 });
  if (d.vencimento && d.vencimento.modo !== "datas" && d.vencimento.campo && !CAMPOS_DA_LISTA[tipo].includes(d.vencimento.campo)) return NextResponse.json({ erro: "Ação inválida para esta lista." }, { status: 400 });
  if (d.encargos && (tipo !== "pagar" || d.acao !== "baixar")) return NextResponse.json({ erro: "Ação inválida para esta lista." }, { status: 400 });
  const invalido = motivoPedidoInvalido(d.acao, d, tipo);
  if (invalido) return NextResponse.json({ erro: invalido }, { status: 400 });

  // Conta bancária: precisa ser da empresa e ativa. No pagar, sem escolha = a conta de pagamento de cada conta.
  // "Alterar conta": a conta nova, pela mesma regra do Editar da linha (o nome vai para `banco`)
  let contaBancariaId: string | null = null;
  let nomeConta: string | null = null;
  if ((d.acao === "baixar" || d.acao === "conta") && d.contaBancariaId) {
    try {
      const r = await contaBancariaParaGravar(d.contaBancariaId, empresaId);
      contaBancariaId = r.contaBancariaId ?? null; nomeConta = r.banco ?? null;
    } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  }

  const pedido: PedidoLote = {
    empresaId, usuarioId, acao: d.acao, ids: d.ids, data: d.data ?? null, formaPagamento: d.formaPagamento ?? null,
    contaBancariaId, banco: d.banco ?? null, vencimento: d.vencimento ?? null, motivo: d.motivo ?? null,
    encargos: d.encargos ?? null, valor: d.valor ?? null, nomeConta,
  };
  let r: ResultadoLote;
  try {
    r = await (tipo === "receber" ? executarLoteReceber(pedido) : executarLotePagar(pedido));
  } catch (e) {
    console.error("[lote]", tipo, d.acao, e);
    return NextResponse.json({ erro: "Não foi possível concluir: nada foi alterado. Tente de novo." }, { status: 500 });
  }
  console.info(JSON.stringify({ evento: "acao_em_lote", quando: new Date().toISOString(), lista: tipo, acao: d.acao, usuarioId, empresaId, pedidas: d.ids.length, feitas: r.feitas.length, ignoradas: r.ignoradas.length }));

  // Confirmação por e-mail das cobranças quitadas (depois do commit; falha não derruba a resposta)
  if (tipo === "receber" && r.quitadas.length) {
    const { enviarConfirmacaoPagamento } = await import("@/lib/email");
    for (const id of r.quitadas) await enviarConfirmacaoPagamento(id).catch(() => {});
  }
  return NextResponse.json({ ok: true, feitas: r.feitas, ignoradas: r.ignoradas, total: r.total, resumo: { pedidas: d.ids.length, feitas: r.feitas.length, ignoradas: r.ignoradas.length } });
}
