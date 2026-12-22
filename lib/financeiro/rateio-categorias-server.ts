import type { Db } from "@/lib/financeiro/movimentos-server";
import { classificacaoDoRateio, type ClassificacaoRateio, type LinhaDeRateio } from "@/lib/financeiro/rateio-filtro";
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

/** Todas as categorias e centros de custo do rateio de cada conta, por "lista:id" (o filtro acha a conta por qualquer linha) */
export async function classificacoesDoRateio(empresaId: string, contas: readonly ContaDoValor[], db: Db): Promise<Map<string, ClassificacaoRateio>> {
  const ids = (lista: ContaDoValor["lista"]) => [...new Set(contas.filter((c) => c.lista === lista).map((c) => c.id))];
  const receber = ids("receber"), pagar = ids("pagar");
  const select = { categoriaId: true, centros: { select: { centroCustoId: true } } } as const;
  const [rs, ps] = await Promise.all([
    receber.length ? db.contaReceberRateio.findMany({ where: { empresaId, contaReceberId: { in: receber } }, select: { ...select, contaReceberId: true } }) : [],
    pagar.length ? db.contaPagarRateio.findMany({ where: { empresaId, contaPagarId: { in: pagar } }, select: { ...select, contaPagarId: true } }) : [],
  ]);
  const grupos = new Map<string, LinhaDeRateio[]>();
  for (const r of rs) grupos.set(`receber:${r.contaReceberId}`, [...(grupos.get(`receber:${r.contaReceberId}`) ?? []), r]);
  for (const r of ps) grupos.set(`pagar:${r.contaPagarId}`, [...(grupos.get(`pagar:${r.contaPagarId}`) ?? []), r]);
  return new Map([...grupos].map(([k, v]) => [k, classificacaoDoRateio(v)!]));
}
