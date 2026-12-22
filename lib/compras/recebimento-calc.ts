/**
 * Recebido de cada item do pedido de compra: as NFs vinculadas + os recebimentos sem NF − o devolvido ao fornecedor
 * (na unidade do produto, a da conciliação). Vale para a situação do pedido (Parcial/Concluído), a tela e o "falta receber" da NF.
 */
export function recebidoDoItem(i: { vinculos?: { quantidade: unknown }[]; recebimentos?: { quantidade: unknown; quantidadeDevolvida: unknown }[] }): number {
  const nf = (i.vinculos ?? []).reduce((s: number, v) => s + Number(v.quantidade), 0);
  const sem = (i.recebimentos ?? []).reduce((s: number, r) => s + Number(r.quantidade) - Number(r.quantidadeDevolvida), 0);
  return Math.round((nf + sem) * 10_000) / 10_000;
}
