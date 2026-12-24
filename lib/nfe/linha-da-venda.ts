/**
 * A linha da venda na NF-e (puro): o total da linha na nota é o da venda, centavo a centavo. Quando a pessoa digitou o
 * total (3 por R$ 100,00), quantidade × unitário de dois decimais dá 99,99; a nota aceita quatro, e o unitário dela é o
 * que fecha no total da venda.
 */
import { totalDaConta } from "@/lib/arredondar";

export function unitarioDaNota(quantidade: number, valorUnitario: number, valorTotal: number): number {
  if (!(quantidade > 0) || totalDaConta(quantidade, valorUnitario) === valorTotal) return valorUnitario;
  const preciso = Math.round((valorTotal / quantidade) * 10_000) / 10_000;
  return totalDaConta(quantidade, preciso) === valorTotal ? preciso : valorUnitario;
}
