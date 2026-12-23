import type { Db } from "@/lib/financeiro/movimentos-server";
import { linhasDoRateio, SELECT_RATEIO_PARTE } from "@/lib/financeiro/rateio-parte";
import { distribuirRateio, temRateio, type LinhaRateio } from "@/lib/financeiro/rateio";

/** A conta de onde o valor veio (null = transferência, saldo inicial, fatura do cartão) */
export interface ContaDoValor { lista: "receber" | "pagar"; id: string }
interface ComCategoria { valor: number; categoriaId?: string | null; categoria?: string | null }

/**
 * Cada valor dividido pelas categorias do rateio da conta de onde veio, somando o valor no centavo (a mesma conta da DRE
 * por centro de custo). A conta guarda a categoria da MAIOR linha: sem dividir, os R$ 1.000 rateados em Material 700 e
 * Escritório 300 apareceriam todos em Material no fluxo mensal e na Análise por categorias, e não na DRE.
 */
export async function dividirPorCategoria<T extends ComCategoria & { conta: ContaDoValor | null }>(empresaId: string, lancamentos: readonly T[], db: Db): Promise<T[]> {
  const ids = (lista: ContaDoValor["lista"]) => [...new Set(lancamentos.flatMap((l) => (l.conta?.lista === lista ? [l.conta.id] : [])))];
  const receber = ids("receber"), pagar = ids("pagar");
  const ordem = [{ ordem: "asc" as const }, { id: "asc" as const }];
  const select = { categoriaId: true, valor: true, percentual: true } as const;
  const [rs, ps] = await Promise.all([
    receber.length ? db.contaReceberRateio.findMany({ where: { empresaId, contaReceberId: { in: receber } }, orderBy: ordem, select: { ...select, contaReceberId: true } }) : [],
    pagar.length ? db.contaPagarRateio.findMany({ where: { empresaId, contaPagarId: { in: pagar } }, orderBy: ordem, select: { ...select, contaPagarId: true } }) : [],
  ]);
  const rateios = new Map<string, LinhaRateio[]>();
  const juntar = (chave: string, r: { categoriaId: string; valor: unknown; percentual: unknown }) =>
    rateios.set(chave, [...(rateios.get(chave) ?? []), { categoriaId: r.categoriaId, valor: Number(r.valor), percentual: Number(r.percentual), centros: [] }]);
  for (const r of rs) juntar(`receber:${r.contaReceberId}`, r);
  for (const r of ps) juntar(`pagar:${r.contaPagarId}`, r);
  return lancamentos.flatMap((l) => {
    const linhas = l.conta ? rateios.get(`${l.conta.lista}:${l.conta.id}`) : undefined;
    if (!linhas || !temRateio(linhas) || !(l.valor > 0)) return [l];
    return distribuirRateio(linhas, l.valor).filter((x) => x.valor !== 0).map((x) => ({ ...l, valor: x.valor, categoriaId: x.categoriaId, categoria: null }));
  });
}

/** O rateio de cada conta (categorias, centros e valores), por "lista:id" */
export async function rateiosPorConta(empresaId: string, contas: readonly ContaDoValor[], db: Db): Promise<Map<string, LinhaRateio[]>> {
  const ids = (lista: ContaDoValor["lista"]) => [...new Set(contas.filter((c) => c.lista === lista).map((c) => c.id))];
  const receber = ids("receber"), pagar = ids("pagar");
  const { select, orderBy } = SELECT_RATEIO_PARTE;
  const [rs, ps] = await Promise.all([
    receber.length ? db.contaReceberRateio.findMany({ where: { empresaId, contaReceberId: { in: receber } }, orderBy, select: { ...select, contaReceberId: true } }) : [],
    pagar.length ? db.contaPagarRateio.findMany({ where: { empresaId, contaPagarId: { in: pagar } }, orderBy, select: { ...select, contaPagarId: true } }) : [],
  ]);
  const grupos = new Map<string, LinhaRateio[]>();
  for (const r of rs) grupos.set(`receber:${r.contaReceberId}`, [...(grupos.get(`receber:${r.contaReceberId}`) ?? []), ...linhasDoRateio([r])]);
  for (const r of ps) grupos.set(`pagar:${r.contaPagarId}`, [...(grupos.get(`pagar:${r.contaPagarId}`) ?? []), ...linhasDoRateio([r])]);
  return grupos;
}
