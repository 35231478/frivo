import { agendarPush } from "@/lib/push/eventos";
import { notificarRecebimento } from "@/lib/push/eventos-financeiro";
import { NextRequest, NextResponse } from "next/server";
import { erroNoCampo } from "@/lib/forms/erros-server";
import { z } from "zod";
import { diaQueExiste } from "@/lib/validations";
import { baixaFutura, msgBaixaFutura } from "@/lib/financeiro/baixa-futura";
import { prisma } from "@/lib/prisma";
import { exigirPermissao } from "@/lib/permissoes-server";
import { contaBancariaParaGravar, respostaRefEmpresa } from "@/lib/ref-empresa";
import { ErroConta, corpoErroConta, registrarRecebimento } from "@/lib/financeiro/parcelas-server";
import { motivoSemConta, msgContaInativa } from "@/lib/financeiro/conta-obrigatoria";
import { motivoEncargosRecebimento } from "@/lib/financeiro/detalhe-lancamento";
import { saldoDaConta } from "@/lib/financeiro/parcelas";

type Params = { params: Promise<{ id: string }> };

const encargo = z.preprocess((v) => (v === "" || v == null ? undefined : Number(v)), z.number().min(0, "Juros, multa, desconto e tarifa não podem ser negativos. Informe zero ou mais.").max(99_999_999).optional());

const schema = z.object({
  /** Sem valor = o que falta receber (baixa total) */
  valor: z.preprocess((v) => (v === "" || v == null ? undefined : Number(v)), z.number().optional()),
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}/, "Informe a data do recebimento").refine(diaQueExiste, "Data do recebimento inválida. Confira o dia, o mês e o ano.")
    .refine((v) => !baixaFutura(v), msgBaixaFutura("Data do recebimento")),
  formaPagamento: z.enum(["BOLETO", "PIX", "TRANSFERENCIA", "DINHEIRO", "CARTAO", "CHEQUE"]).optional().nullable(),
  contaBancariaId: z.string().optional().nullable(),
  comentario: z.string().max(500).optional().nullable(),
  /**
   * PR B do detalhe (o "Informar recebimento" do Conta Azul): juros, multa, desconto e tarifa deste recebimento. Juros
   * e multa entram A MAIS no caixa (não abatem a conta); desconto e tarifa entram A MENOS (a conta quita igual). Sem
   * eles, 0. Ver motivoEncargosRecebimento.
   */
  juros: encargo, multa: encargo, desconto: encargo, tarifa: encargo,
  /** Outro lançamento igual de propósito (lib/ao-mesmo-tempo/repetida) */
  confirmarRepetida: z.boolean().optional(),
});

/** Histórico de recebimentos da conta (gaveta de detalhes) */
export async function GET(_req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const lista = await prisma.contaReceberRecebimento.findMany({
    where: { contaReceberId: id, empresaId: guard.session.user!.empresaId },
    orderBy: [{ data: "asc" }, { criadoEm: "asc" }],
    select: {
      id: true, valor: true, data: true, formaPagamento: true, origem: true, observacao: true, contaBancaria: { select: { nome: true } }, usuario: { select: { nome: true } },
      estornadoEm: true, motivoEstorno: true, estornadoPor: { select: { nome: true } },
    },
  });
  return NextResponse.json(lista.map((r) => ({
    ...r, valor: Number(r.valor), contaBancaria: r.contaBancaria?.nome ?? null, usuario: r.usuario?.nome ?? null, estornadoPor: r.estornadoPor?.nome ?? null,
  })));
}

/**
 * Informar recebimento — total ou PARCIAL. O saldo que falta continua em aberto (com o vencimento
 * dela); cada baixa fica no histórico. Regras: lib/financeiro/parcelas (+ conta-receber-gestao).
 */
export async function POST(req: NextRequest, { params }: Params) {
  const guard = await exigirPermissao("financeiro", "contasReceber");
  if (guard.erro) return guard.resposta;
  const { id } = await params;
  const empresaId = guard.session.user!.empresaId;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ erro: parsed.error.issues[0]?.message ?? "Dados inválidos. Confira os campos e tente de novo.", detalhes: parsed.error.flatten() }, { status: 400 });
  const d = parsed.data;

  const enc = { juros: d.juros ?? 0, multa: d.multa ?? 0, desconto: d.desconto ?? 0, tarifa: d.tarifa ?? 0 };
  if (enc.juros + enc.multa + enc.desconto + enc.tarifa > 0) {
    const daConta = await prisma.contaReceber.findFirst({ where: { id, empresaId }, select: { valor: true, valorRecebido: true, status: true, lancamentoId: true } });
    const valor = d.valor ?? (daConta ? saldoDaConta({ valor: Number(daConta.valor), valorRecebido: Number(daConta.valorRecebido), status: daConta.status }) : 0);
    const m = motivoEncargosRecebimento(valor, enc);
    if (m) return NextResponse.json({ erro: m }, { status: 400 });
  }

  let contaBancaria: Awaited<ReturnType<typeof contaBancariaParaGravar>>;
  try { contaBancaria = await contaBancariaParaGravar(d.contaBancariaId, empresaId); } catch (e) { const r = respostaRefEmpresa(e); if (r) return r; throw e; }

  // Conta obrigatória (pergunta 7): a escolhida; sem ela, a da própria conta (registrarRecebimento). Sem nenhuma, 400
  if (!contaBancaria.contaBancariaId) {
    const daConta = await prisma.contaReceber.findFirst({ where: { id, empresaId }, select: { contaBancariaId: true, contaBancaria: { select: { nome: true, ativo: true } } } });
    const semConta = daConta && motivoSemConta("receber", daConta.contaBancariaId);
    if (semConta) return NextResponse.json({ erro: semConta }, { status: 400 });
    if (daConta?.contaBancaria && !daConta.contaBancaria.ativo) return erroNoCampo("contaBancariaId", msgContaInativa(daConta.contaBancaria.nome));
  }

  try {
    const r = await prisma.$transaction((tx) => registrarRecebimento(tx, {
      empresaId, contaId: id, valor: d.valor, data: new Date(d.data.slice(0, 10)),
      formaPagamento: d.formaPagamento ?? null, contaBancariaId: contaBancaria.contaBancariaId ?? null,
      origem: "MANUAL", observacao: d.comentario?.trim() || null, usuarioId: guard.session.user!.id,
      // O Frivo grava juros e multa juntos em jurosMulta (relatórios antigos); a multa fica também à parte
      jurosMulta: enc.juros + enc.multa, multa: enc.multa, desconto: enc.desconto, tarifa: enc.tarifa,
      conferirRepetida: !d.confirmarRepetida,
    }), { timeout: 20_000 });
    agendarPush(() => notificarRecebimento(empresaId, r.recebimentoId));
    if (r.quitou) {
      const { enviarConfirmacaoPagamento } = await import("@/lib/email");
      await enviarConfirmacaoPagamento(id).catch(() => {});
    }
    return NextResponse.json({ ok: true, ...r }, { status: 201 });
  } catch (e) {
    if (e instanceof ErroConta) return NextResponse.json(corpoErroConta(e), { status: e.status });
    throw e;
  }
}
