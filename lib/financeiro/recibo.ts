/**
 * O recibo do cliente: quanto ele pagou de verdade. O principal vem dos recebimentos; juros e multa somam, desconto
 * diminui. A tarifa do banco sai do que a empresa recebe, não do que o cliente pagou: fica de fora.
 */
import { dinheiroDoRecebimento } from "@/lib/financeiro/boleto-situacao";

export interface RecebimentoDoRecibo { valor: unknown; jurosMulta?: unknown; desconto?: unknown; data: Date; formaPagamento: string | null }

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);

export function valoresDoRecibo(conta: { valor: unknown; recebimentos: readonly RecebimentoDoRecibo[] }) {
  const recs = conta.recebimentos;
  // conta recebida antes de existir o registro de cada baixa: vale o valor da conta
  if (!recs.length) return { total: cent(conta.valor) / 100, linhas: [], pagamentos: [] };
  const soma = (f: (r: RecebimentoDoRecibo) => unknown) => recs.reduce((s, r) => s + cent(f(r)), 0) / 100;
  const principal = soma((r) => r.valor), juros = soma((r) => r.jurosMulta), desconto = soma((r) => r.desconto);
  const linhas: { rotulo: string; valor: number }[] = [];
  if (juros > 0 || desconto > 0) {
    linhas.push({ rotulo: "Valor da cobrança", valor: principal });
    if (juros > 0) linhas.push({ rotulo: "Juros e multa", valor: juros });
    if (desconto > 0) linhas.push({ rotulo: "Desconto", valor: -desconto });
  }
  return {
    total: (cent(principal) + cent(juros) - cent(desconto)) / 100,
    linhas,
    pagamentos: recs.map((r) => ({ data: r.data, forma: r.formaPagamento, valor: dinheiroDoRecebimento({ valor: r.valor, jurosMulta: r.jurosMulta, desconto: r.desconto }) })),
  };
}
