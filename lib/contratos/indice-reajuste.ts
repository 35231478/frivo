/**
 * O percentual de reajuste do IPCA, do IGP-M e do INPC: o acumulado dos últimos 12 meses publicados, pelas séries abertas
 * do Banco Central (SGS). É só uma SUGESTÃO para o campo "Percentual": a pessoa confere e pode trocar. Sem resposta do
 * Banco Central, o campo fica para digitar. O `fetch` entra por parâmetro para os testes.
 */
import type { Competencia } from "@/lib/contratos/reajuste";

export const INDICES_PUBLICADOS = ["IPCA", "IGPM", "INPC"] as const;
export type IndicePublicado = (typeof INDICES_PUBLICADOS)[number];
/** As séries mensais (variação % no mês) do SGS */
export const SERIE_BCB: Record<IndicePublicado, number> = { IPCA: 433, IGPM: 189, INPC: 188 };

export type Acumulado = { indice: IndicePublicado; percentual: number; de: Competencia; ate: Competencia };

/** O acumulado composto de 12 variações mensais, em %, com 2 casas: (1 + v1) × … × (1 + v12) − 1 */
export function acumular(variacoes: readonly number[]): number {
  const fator = variacoes.reduce((f, v) => f * (1 + v / 100), 1);
  return Math.round((fator - 1) * 10_000) / 100;
}

/** A resposta do SGS ([{ data: "01/11/2026", valor: "0.39" }]) em acumulado; null = faltam meses ou veio outra coisa */
export function lerSerie(indice: IndicePublicado, corpo: unknown): Acumulado | null {
  if (!Array.isArray(corpo) || corpo.length < 12) return null;
  const meses = corpo.slice(-12).map((x: { data?: unknown; valor?: unknown }) => {
    const d = /^\d{2}\/(\d{2})\/(\d{4})$/.exec(String(x?.data ?? ""));
    const valor = x?.valor == null || x.valor === "" ? NaN : Number(x.valor);
    return d && Number.isFinite(valor) ? { ano: Number(d[2]), mes: Number(d[1]), valor } : null;
  });
  if (meses.some((m) => !m)) return null;
  const ok = meses as { ano: number; mes: number; valor: number }[];
  // 12 meses seguidos: um mês faltando no meio daria um acumulado errado
  if (ok.some((m, i) => i > 0 && m.ano * 12 + m.mes !== ok[i - 1].ano * 12 + ok[i - 1].mes + 1)) return null;
  const { ano, mes } = ok[0], fim = ok[11];
  return { indice, percentual: acumular(ok.map((m) => m.valor)), de: { ano, mes }, ate: { ano: fim.ano, mes: fim.mes } };
}

export async function acumuladoDoIndice(indice: IndicePublicado, buscar: typeof fetch = fetch): Promise<Acumulado | null> {
  try {
    const r = await buscar(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${SERIE_BCB[indice]}/dados/ultimos/12?formato=json`, { signal: AbortSignal.timeout(8_000), cache: "no-store" });
    return r.ok ? lerSerie(indice, await r.json()) : null;
  } catch {
    return null;
  }
}
