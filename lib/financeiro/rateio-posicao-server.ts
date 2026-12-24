/**
 * Quanto de cada conta com rateio já tinha sido baixado antes de um valor: a posição que a divisão usa
 * (rateio.ts › pedacoDoRateio). Todo relatório que divide uma baixa ou o que falta pergunta aqui, então a mesma baixa cai
 * nas mesmas categorias em qualquer período e em qualquer tela. Só da empresa.
 */
import type { Db } from "@/lib/financeiro/movimentos-server";
import type { ContaDoValor } from "@/lib/financeiro/rateio-categorias-server";
import { dinheiroDoRecebimento } from "@/lib/financeiro/boleto-situacao";
import { PAGAMENTO_VALENDO } from "@/lib/financeiro/pagamento-pagar";
import { chaveDiaCivil } from "@/lib/fuso";
import { emLotesDeIds } from "@/lib/lotes-ids";

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);

export interface PosicoesNoRateio {
  /** Em reais, o dinheiro das baixas anteriores a esta ("r-id", "p-id"); recebida antiga: 0 */
  daBaixa(movimentoId: string): number;
  /** Em reais, o dinheiro das baixas de dias anteriores */
  doDia(conta: ContaDoValor, dia: string): number;
  /** Em reais, o que já foi abatido da conta: onde começa o que falta */
  doAberto(conta: ContaDoValor): number;
  /** Em reais, onde começa a perda: o que falta depois dela é zero */
  daPerda(conta: ContaDoValor, perda: number): number;
}

/** `contas`: só as que têm rateio */
export async function posicoesNoRateio(empresaId: string, contas: readonly ContaDoValor[], db: Db): Promise<PosicoesNoRateio> {
  const ids = (lista: ContaDoValor["lista"]) => [...new Set(contas.filter((c) => c.lista === lista).map((c) => c.id))];
  const receber = ids("receber"), pagar = ids("pagar");
  // A ordem das baixas é a do dia; no mesmo dia, a de registro
  const [recebimentos, pagamentos, crs, cps] = await Promise.all([
    emLotesDeIds(receber, (lote) => db.contaReceberRecebimento.findMany({
      where: { empresaId, contaReceberId: { in: lote }, estornadoEm: null },
      select: { id: true, contaReceberId: true, valor: true, jurosMulta: true, desconto: true, tarifa: true, data: true, criadoEm: true },
    })),
    emLotesDeIds(pagar, (lote) => db.pagamentoContaPagar.findMany({
      where: { ...PAGAMENTO_VALENDO, contaPagarId: { in: lote }, contaPagar: { empresaId } }, select: { id: true, contaPagarId: true, valor: true, dataPagamento: true, criadoEm: true },
    })),
    emLotesDeIds(receber, (lote) => db.contaReceber.findMany({ where: { empresaId, id: { in: lote } }, select: { id: true, valor: true, valorRecebido: true } })),
    emLotesDeIds(pagar, (lote) => db.contaPagar.findMany({ where: { empresaId, id: { in: lote } }, select: { id: true, valorTotal: true, valorPago: true } })),
  ]);
  const baixas = [
    ...recebimentos.map((r) => ({ id: `r-${r.id}`, conta: `receber:${r.contaReceberId}`, dia: chaveDiaCivil(r.data), criadoEm: r.criadoEm, valor: cent(dinheiroDoRecebimento(r)) })),
    ...pagamentos.map((p) => ({ id: `p-${p.id}`, conta: `pagar:${p.contaPagarId}`, dia: chaveDiaCivil(p.dataPagamento), criadoEm: p.criadoEm, valor: cent(p.valor) })),
  ].sort((a, b) => a.dia.localeCompare(b.dia) || a.criadoEm.getTime() - b.criadoEm.getTime() || (a.id < b.id ? -1 : 1));
  const soma = new Map<string, number>(), antes = new Map<string, number>(), porConta = new Map<string, typeof baixas>();
  for (const b of baixas) {
    antes.set(b.id, soma.get(b.conta) ?? 0);
    soma.set(b.conta, (soma.get(b.conta) ?? 0) + b.valor);
    if (!porConta.has(b.conta)) porConta.set(b.conta, []);
    porConta.get(b.conta)!.push(b);
  }
  const conta = new Map<string, { valor: number; abatido: number }>([
    ...crs.map((c) => [`receber:${c.id}`, { valor: cent(c.valor), abatido: cent(c.valorRecebido) }] as const),
    ...cps.map((c) => [`pagar:${c.id}`, { valor: cent(c.valorTotal), abatido: cent(c.valorPago) }] as const),
  ]);
  const chave = (c: ContaDoValor) => `${c.lista}:${c.id}`;
  return {
    daBaixa: (id) => (antes.get(id) ?? 0) / 100,
    doDia: (c, dia) => (porConta.get(chave(c)) ?? []).reduce((s, b) => (b.dia < dia ? s + b.valor : s), 0) / 100,
    doAberto: (c) => (conta.get(chave(c))?.abatido ?? 0) / 100,
    daPerda: (c, perda) => Math.max(0, (conta.get(chave(c))?.valor ?? 0) - cent(perda)) / 100,
  };
}

/** Onde começa o valor de uma linha do extrato: a baixa pela ordem dela, a conta em aberto pelo que já foi abatido */
export const posicaoDaLinha = (p: PosicoesNoRateio, l: { id: string; realizada: boolean }, conta: ContaDoValor): number => (l.realizada ? p.daBaixa(l.id) : p.doAberto(conta));
