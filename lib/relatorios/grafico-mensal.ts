/**
 * O gráfico mês a mês dos relatórios (components/relatorios/grafico-mensal.tsx): as séries, as cores e o eixo.
 * Regras PURAS, usadas pela tela e pelos testes.
 *
 *  - No máximo seis séries com cor própria, na ordem fixa de lib/ui/tokens (seriesCategorias): as de maior volume no
 *    período; o resto soma em "Outros" (cinza). A cor segue a série (o id), não a posição: um filtro que tira uma
 *    série não repinta as outras.
 *  - O eixo: linhas com sinal (o saldo pode ser negativo) ou barras empilhadas (só valores positivos).
 */
import { serieOutros, seriesCategorias } from "@/lib/ui/tokens";
import { escalaComSinal } from "@/lib/financeiro/fluxo-diario";

export const MAX_SERIES = seriesCategorias.length;
export const ID_OUTROS = "__outros";

export interface SerieMensal {
  id: string;
  nome: string;
  /** Um valor por mês, na ordem dos meses */
  valores: number[];
}

export interface SerieComCor extends SerieMensal {
  cor: string;
}

const cent = (n: number) => Math.round(n * 100);

/**
 * As séries do gráfico: as `max` de maior volume (a soma dos valores sem sinal), na ordem em que vieram, cada uma com a
 * cor da sua posição entre todos os ids (`todosIds`, ou os das séries) ordenados (estável entre filtros); o resto em "Outros".
 */
export function seriesDoGrafico(series: readonly SerieMensal[], nomeOutros: string, max = MAX_SERIES, todosIds?: readonly string[]): SerieComCor[] {
  const volume = (s: SerieMensal) => s.valores.reduce((t, v) => t + Math.abs(cent(v)), 0);
  const comValor = series.filter((s) => volume(s) > 0);
  const maiores = new Set([...comValor].sort((a, b) => volume(b) - volume(a) || a.nome.localeCompare(b.nome, "pt-BR")).slice(0, comValor.length > max ? max : comValor.length).map((s) => s.id));
  // `todosIds`: as séries de antes do filtro (a tela que mostra só uma mantém a cor dela)
  const cores = new Map([...(todosIds ?? series.map((s) => s.id))].sort((a, b) => a.localeCompare(b)).map((id, i) => [id, i]));
  // A cor é a da posição do id; duas séries com a mesma posição módulo 6 não podem ficar juntas: usa a próxima livre
  const usadas = new Set<number>();
  const saida: SerieComCor[] = [];
  for (const s of comValor) {
    if (!maiores.has(s.id)) continue;
    let i = (cores.get(s.id) ?? 0) % seriesCategorias.length;
    while (usadas.has(i)) i = (i + 1) % seriesCategorias.length;
    usadas.add(i);
    saida.push({ ...s, cor: seriesCategorias[i] });
  }
  const resto = comValor.filter((s) => !maiores.has(s.id));
  if (resto.length) {
    const n = resto[0].valores.length;
    const valores = Array.from({ length: n }, (_, m) => resto.reduce((t, s) => t + cent(s.valores[m] ?? 0), 0) / 100);
    saida.push({ id: ID_OUTROS, nome: nomeOutros, valores, cor: serieOutros });
  }
  return saida;
}

/** O eixo das linhas: do menor ao maior valor de todas as séries, com o zero dentro */
export function eixoDasLinhas(series: readonly SerieMensal[]) {
  const todos = series.flatMap((s) => s.valores);
  return escalaComSinal(Math.min(0, ...todos), Math.max(0, ...todos));
}

/** O eixo das barras empilhadas: do zero à maior soma de um mês */
export function eixoDasBarras(series: readonly SerieMensal[]) {
  const n = Math.max(0, ...series.map((s) => s.valores.length));
  const somas = Array.from({ length: n }, (_, m) => series.reduce((t, s) => t + Math.max(0, s.valores[m] ?? 0), 0));
  return escalaComSinal(0, Math.max(0, ...somas));
}
