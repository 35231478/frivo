import type { Db } from "@/lib/financeiro/movimentos-server";
import { lerRateios } from "@/lib/financeiro/leitura-direta";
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
  const rateios = await rateiosPorConta(empresaId, lancamentos.flatMap((l) => l.conta ?? []), db);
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
  const [rs, ps] = await Promise.all([lerRateios(empresaId, "receber", receber, db), lerRateios(empresaId, "pagar", pagar, db)]);
  return new Map([...[...rs].map(([id, r]) => [`receber:${id}`, r] as const), ...[...ps].map(([id, r]) => [`pagar:${id}`, r] as const)]);
}
