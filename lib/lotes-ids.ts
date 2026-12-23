/**
 * Consultas com `id: { in: [...] }` em lotes. O PostgreSQL aceita no máximo 32.767 parâmetros por consulta, e cada id
 * do `in` é um. Com anos de lançamentos (o extrato de 3 anos tinha 42.906 ids), a consulta inteira quebrava a tela.
 */

/** Ids por consulta: bem abaixo do limite, com folga para os outros parâmetros da consulta */
export const LOTE_IDS = 10_000;

/** Os ids em pedaços de até `tamanho` */
export function lotesDeIds<T>(ids: readonly T[], tamanho = LOTE_IDS): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < ids.length; i += tamanho) out.push(ids.slice(i, i + tamanho));
  return out;
}

/** Roda a consulta em cada lote (em paralelo) e junta os resultados, na ordem dos lotes */
export async function emLotesDeIds<I, R>(ids: readonly I[], consulta: (lote: I[]) => Promise<R[]>, tamanho = LOTE_IDS): Promise<R[]> {
  if (!ids.length) return [];
  return (await Promise.all(lotesDeIds(ids, tamanho).map(consulta))).flat();
}
