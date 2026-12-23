/** RELATÓRIOS DO OPERACIONAL: a série de um gráfico, por dia ou por mês. Puro. */
import type { Periodo } from "@/lib/periodo";
import { pontosDoPeriodo } from "./abas";

export interface PontoGrafico { chave: string; valor: number | null }
export interface SerieGrafico { porMes: boolean; pontos: PontoGrafico[] }

/** Os pontos do período e, em cada um, o valor dos itens que caem nele (`dias` = o dia de cada item) */
export function serieDoPeriodo(periodo: Periodo["dias"], dias: string[], valorDe: (indices: number[]) => number | null): SerieGrafico {
  return seriesDoPeriodo(periodo, [{ dias, valorDe }])[0];
}

/** Mais de uma série no mesmo gráfico: os mesmos pontos para todas */
export function seriesDoPeriodo(periodo: Periodo["dias"], series: { dias: string[]; valorDe: (indices: number[]) => number | null }[]): SerieGrafico[] {
  const { porMes, chaves } = pontosDoPeriodo(periodo, series.flatMap((s) => s.dias));
  return series.map(({ dias, valorDe }) => {
    const grupos = new Map<string, number[]>();
    dias.forEach((d, i) => { const k = porMes ? d.slice(0, 7) : d; const g = grupos.get(k); if (g) g.push(i); else grupos.set(k, [i]); });
    return { porMes, pontos: chaves.map((chave) => ({ chave, valor: valorDe(grupos.get(chave) ?? []) })) };
  });
}
