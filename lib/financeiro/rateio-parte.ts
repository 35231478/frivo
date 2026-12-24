/**
 * A PARTE FILTRADA da conta com rateio (decisão de 22/12, como no Conta Azul): com o filtro de uma categoria ou de um
 * centro de custo, a lista mostra e soma só a parte da conta que é daquela categoria ou daquele centro. O valor cheio
 * fica no detalhe da conta. A divisão é a mesma da DRE por centro de custo (dre-centros › dividirPeloRateio), então o
 * total da lista filtrada fecha com a coluna do centro e com a linha da categoria. Regras puras, sem Prisma.
 */
import { SEM_CLASSIFICACAO } from "@/lib/financeiro/categoria";
import { dividirPeloRateio } from "@/lib/financeiro/dre-centros";
import { temRateio, type LinhaRateio } from "@/lib/financeiro/rateio";
import { formatarMoeda } from "@/lib/utils";
import { saldoDaConta } from "@/lib/financeiro/parcelas";

/** A categoria e o centro do filtro (vazio = todos). Uma lista, ou os ids separados por vírgula na URL = qualquer um deles */
export interface FiltroClassificacao { categoria?: string | readonly string[] | null; centro?: string | readonly string[] | null }

const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
export const idsDoFiltro = (v: FiltroClassificacao["categoria"]): readonly string[] => (typeof v === "string" ? v.split(",").filter(Boolean) : v ?? []);
const lista = idsDoFiltro;

export const temFiltroDeClassificacao = (f: FiltroClassificacao) => lista(f.categoria).length > 0 || lista(f.centro).length > 0;

export { SEM_CLASSIFICACAO };

/**
 * Quanto de `valor` é da categoria e do centro do filtro. Sem filtro, ou sem rateio, o valor inteiro (a conta só está na
 * lista porque passou no filtro). `soCentros`: o encargo da baixa tem categoria própria e divide só pelos centros.
 * `antes`: quanto da conta já tinha sido baixado antes deste valor (rateio.ts › pedacoDoRateio).
 */
export function parteFiltrada(valor: number, linhas: readonly LinhaRateio[] | null | undefined, f: FiltroClassificacao, soCentros = false, antes = 0): number {
  const categorias = soCentros ? [] : lista(f.categoria), centros = lista(f.centro);
  if ((!categorias.length && !centros.length) || !linhas || !temRateio(linhas) || !(valor > 0)) return valor;
  const soma = dividirPeloRateio({ tipo: "ENTRADA", dia: "", valor, categoriaId: null }, linhas, soCentros, antes)
    .filter((p) => (!categorias.length || categorias.includes(p.categoriaId ?? SEM_CLASSIFICACAO)) && (!centros.length || centros.includes(p.centroCustoId ?? SEM_CLASSIFICACAO)))
    .reduce((s, p) => s + cent(p.valor), 0);
  return soma / 100;
}

/** O rateio como o banco devolve */
export interface RateioDoBanco { categoriaId: string; valor: unknown; percentual: unknown; centros: readonly { centroCustoId: string; valor: unknown; percentual: unknown }[] }
export const SELECT_RATEIO_PARTE = {
  orderBy: [{ ordem: "asc" as const }, { id: "asc" as const }],
  select: { categoriaId: true, valor: true, percentual: true, centros: { orderBy: { id: "asc" as const }, select: { centroCustoId: true, valor: true, percentual: true } } },
};
export const linhasDoRateio = (rs: readonly RateioDoBanco[]): LinhaRateio[] => rs.map((r) => ({
  categoriaId: r.categoriaId, valor: Number(r.valor), percentual: Number(r.percentual),
  centros: r.centros.map((c) => ({ centroCustoId: c.centroCustoId, valor: Number(c.valor), percentual: Number(c.percentual) })),
}));

/** A parte de uma conta a receber: o valor, o que entrou, o que falta e a perda (null = sem filtro ou sem rateio: vale a conta) */
export interface ParteReceber { valor: number; valorRecebido: number; valorPerda: number | null }
export function parteDaContaReceber(
  c: { status: string; valor: unknown; valorRecebido?: unknown; valorPerda?: unknown }, rateios: readonly RateioDoBanco[] | null | undefined, f: FiltroClassificacao,
): ParteReceber | null {
  if (!rateios || !temRateio(rateios) || !temFiltroDeClassificacao(f)) return null;
  const linhas = linhasDoRateio(rateios);
  const parte = (v: unknown, antes = 0) => parteFiltrada(Number(v ?? 0), linhas, f, false, antes);
  // A perda é o fim da conta: o que sobrou depois do que entrou
  return { valor: parte(c.valor), valorRecebido: parte(c.valorRecebido), valorPerda: c.valorPerda == null ? null : parte(c.valorPerda, Math.max(0, cent(c.valor) - cent(c.valorPerda)) / 100) };
}

/** A parte de uma conta a pagar: o total, o que saiu e o que falta */
export interface PartePagar { valorTotal: number; valorPago: number; saldoRestante: number }
export function parteDaContaPagar(
  c: { valorTotal: unknown; valorPago: unknown; saldoRestante: unknown }, rateios: readonly RateioDoBanco[] | null | undefined, f: FiltroClassificacao,
): PartePagar | null {
  if (!rateios || !temRateio(rateios) || !temFiltroDeClassificacao(f)) return null;
  const linhas = linhasDoRateio(rateios);
  const valorTotal = parteFiltrada(Number(c.valorTotal), linhas, f), valorPago = parteFiltrada(Number(c.valorPago), linhas, f);
  // Na conta em aberto, o que falta é o total menos o que saiu, para a linha fechar no centavo
  const saldoRestante = Number(c.saldoRestante) > 0 ? Math.max(0, cent(valorTotal) - cent(valorPago)) / 100 : 0;
  return { valorTotal, valorPago, saldoRestante };
}

/** A soma do filtro: o valor e o que falta receber */
export function somaDasPartesReceber(contas: readonly { status: string; valor: unknown; valorRecebido?: unknown; rateios: readonly RateioDoBanco[] }[], f: FiltroClassificacao) {
  let total = 0, aberto = 0;
  for (const c of contas) {
    const p = parteDaContaReceber(c, c.rateios, f) ?? { valor: Number(c.valor), valorRecebido: Number(c.valorRecebido ?? 0) };
    total += cent(c.status === "RENEGOCIADO" ? p.valorRecebido : p.valor);
    if (["PREVISTO", "A_RECEBER", "ATRASADO"].includes(c.status)) aberto += cent(saldoDaConta({ status: c.status, valor: p.valor, valorRecebido: p.valorRecebido }));
  }
  return { total: total / 100, aberto: aberto / 100 };
}
export function somaDasPartesPagar(contas: readonly { status: string; valorTotal: unknown; valorPago: unknown; saldoRestante: unknown; rateios: readonly RateioDoBanco[] }[], f: FiltroClassificacao) {
  let total = 0, pago = 0, aberto = 0;
  for (const c of contas) {
    const p = parteDaContaPagar(c, c.rateios, f) ?? { valorTotal: Number(c.valorTotal), valorPago: Number(c.valorPago), saldoRestante: Number(c.saldoRestante) };
    total += cent(p.valorTotal);
    pago += cent(p.valorPago);
    if (["PENDENTE", "PAGO_PARCIAL", "VENCIDO"].includes(c.status)) aberto += cent(p.saldoRestante);
  }
  return { total: total / 100, pago: pago / 100, aberto: aberto / 100 };
}

/** A dica do valor na lista: quanto é a conta inteira, quando ali está só a parte do filtro */
export const dicaDaParte = (parte: unknown, valorCheio: number | undefined) =>
  (parte != null && parte !== false && valorCheio != null ? `Parte do filtro. Valor da conta: ${formatarMoeda(valorCheio)}` : undefined);
