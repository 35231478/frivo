import type { CustosCompra } from "@/lib/compras/movimento";

/**
 * Recebido de cada item do pedido de compra: as NFs vinculadas + os recebimentos sem NF − o devolvido ao fornecedor
 * (na unidade do produto, a da conciliação). Vale para a situação do pedido (Parcial/Concluído), a tela e o "falta receber" da NF.
 */
export function recebidoDoItem(i: { vinculos?: { quantidade: unknown }[]; recebimentos?: { quantidade: unknown; quantidadeDevolvida: unknown }[] }): number {
  const nf = (i.vinculos ?? []).reduce((s: number, v) => s + Number(v.quantidade), 0);
  const sem = (i.recebimentos ?? []).reduce((s: number, r) => s + Number(r.quantidade) - Number(r.quantidadeDevolvida), 0);
  return Math.round((nf + sem) * 10_000) / 10_000;
}

type PorNf = { quantidade: unknown; valorUnitario: unknown };
type SemNf = PorNf & { quantidadeDevolvida: unknown };
/** O item com o que já chegou e quanto custou (lib/compras/movimento › ItemRecebido) */
export function itemComRecebido(i: { quantidade: unknown; valorEstimado: unknown; valorReal?: unknown; vinculos: PorNf[]; recebimentos: SemNf[] }) {
  const soma = (vs: PorNf[]) => vs.reduce((s: number, v) => s + (Number(v.quantidade) - Number((v as Partial<SemNf>).quantidadeDevolvida ?? 0)) * Number(v.valorUnitario), 0);
  return {
    quantidade: Number(i.quantidade), valorEstimado: i.valorEstimado == null ? null : Number(i.valorEstimado), valorReal: i.valorReal == null ? null : Number(i.valorReal),
    recebido: recebidoDoItem(i), recebidoPorNf: recebidoDoItem({ vinculos: i.vinculos }), valorRecebido: soma(i.vinculos) + soma(i.recebimentos),
  };
}

export const custosDe = (r: Record<keyof CustosCompra, unknown>): CustosCompra => ({
  frete: Number(r.frete), seguro: Number(r.seguro), impostos: Number(r.impostos), outrasDespesas: Number(r.outrasDespesas), desconto: Number(r.desconto),
});
/** Os recebimentos do banco como a regra lê (lib/compras/movimento › custosLevados) */
export const recebimentosParaCustos = (rs: readonly (Record<keyof CustosCompra, unknown> & { itens: readonly SemNf[] })[]) =>
  rs.map((r) => ({ ...custosDe(r), itens: r.itens.map((i) => ({ quantidade: Number(i.quantidade), devolvido: Number(i.quantidadeDevolvida), valorUnitario: Number(i.valorUnitario) })) }));
