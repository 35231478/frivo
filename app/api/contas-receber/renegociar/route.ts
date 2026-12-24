import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { contaBancariaParaGravar, respostaRefEmpresa } from "@/lib/ref-empresa";
import { ErroConta, corpoErroConta } from "@/lib/financeiro/parcelas-server";
import { MAX_RENEGOCIAR, ensaiarRenegociacao, renegociar, renegociaveisDoCliente } from "@/lib/financeiro/renegociacao-server";
import { MAX_DIAS_LEMBRETE, MAX_PARCELAS_RENEGOCIACAO } from "@/lib/financeiro/renegociacao";

const num = z.preprocess((v) => (v === "" || v == null ? 0 : Number(v)), z.number());
const forma = z.enum(["BOLETO", "PIX", "TRANSFERENCIA", "DINHEIRO", "CARTAO", "CHEQUE"]).optional().nullable();
/** Cada parcela com o que é só dela (vazio = o da renegociação) */
const parcela = z.object({
  vencimento: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe o vencimento de cada parcela."),
  valor: z.preprocess((v) => Number(v), z.number()),
  juros: num.optional(), multa: num.optional(), desconto: num.optional(),
  formaPagamento: forma, contaBancariaId: z.string().optional().nullable(), descricao: z.string().max(400).optional().nullable(),
});
const schema = z.object({
  contaIds: z.array(z.string()).min(1, "Escolha pelo menos uma cobrança.").max(MAX_RENEGOCIAR),
  juros: num.optional(), multa: num.optional(), desconto: num.optional(),
  parcelas: z.array(parcela).min(1, "Informe o vencimento.").max(MAX_PARCELAS_RENEGOCIACAO, `No máximo ${MAX_PARCELAS_RENEGOCIACAO} parcelas.`),
  formaPagamento: forma,
  contaBancariaId: z.string().optional().nullable(),
  observacao: z.string().max(500).optional().nullable(),
  descontoAntecipado: z.object({ tipo: z.enum(["VALOR", "PERCENTUAL"]), valor: num }).optional().nullable(),
  lembreteDiasAntes: z.number().int().min(0).max(MAX_DIAS_LEMBRETE).optional().nullable(),
  /** Só confere (nada é gravado): a tela chama antes de cancelar o boleto antigo */
  ensaio: z.boolean().optional(),
});

/** As cobranças do cliente para escolher na renegociação (as que não podem vêm com o porquê). Contas a Receber. */
export async function GET(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const clienteId = req.nextUrl.searchParams.get("clienteId");
  if (!clienteId) return NextResponse.json({ erro: "Informe o cliente." }, { status: 400 });
  return NextResponse.json(await renegociaveisDoCliente(guard.session.user!.empresaId, clienteId));
}

/**
 * Renegociar: 1+ cobranças em aberto do mesmo cliente viram uma conta nova (saldo + juros + multa −
 * desconto), à vista ou parcelada, cada parcela com o que é só dela. Permissão: Financeiro › Perdas (o mesmo nível de decisão da perda).
 */
export async function POST(req: NextRequest) {
  const guard = await exigirPermissao("financeiro", "perdas");
  if (guard.erro) return guard.resposta;
  const empresaId = guard.session.user!.empresaId;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.", detalhes: parsed.error.flatten() }, { status: 400 });
  const d = parsed.data;
  let contaBancaria: Awaited<ReturnType<typeof contaBancariaParaGravar>> | null = null;
  if (d.contaBancariaId !== undefined) {
    try { contaBancaria = await contaBancariaParaGravar(d.contaBancariaId, empresaId); } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  }
  // A conta de cada parcela também é conferida na empresa (uma vez cada)
  const daParcela = new Map<string, string | null>();
  for (const id of new Set(d.parcelas.map((p) => p.contaBancariaId).filter((x): x is string => !!x))) {
    try { daParcela.set(id, (await contaBancariaParaGravar(id, empresaId)).contaBancariaId ?? null); } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }
  }
  const pedido = {
    empresaId, contaIds: d.contaIds, juros: d.juros, multa: d.multa, desconto: d.desconto,
    plano: d.parcelas.map((p) => ({ ...p, contaBancariaId: p.contaBancariaId ? daParcela.get(p.contaBancariaId) ?? null : null })),
    formaPagamento: d.formaPagamento ?? null, observacao: d.observacao ?? null, usuarioId: guard.session.user!.id,
    descontoAntecipado: d.descontoAntecipado ?? null, lembreteDiasAntes: d.lembreteDiasAntes ?? null,
    ...(contaBancaria && { contaBancariaId: contaBancaria.contaBancariaId ?? null }),
  };
  try {
    if (d.ensaio) { await ensaiarRenegociacao(pedido); return NextResponse.json({ ok: true, ensaio: true }); }
    const r = await prisma.$transaction((tx) => renegociar(tx, pedido), { timeout: 30_000 });
    return NextResponse.json({ ok: true, ...r }, { status: 201 });
  } catch (e) {
    if (e instanceof ErroConta) return NextResponse.json(corpoErroConta(e), { status: e.status });
    throw e;
  }
}
