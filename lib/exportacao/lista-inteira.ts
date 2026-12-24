import { lotesDeIds } from "@/lib/lotes-ids";

/**
 * A LISTA INTEIRA, em lotes: para a planilha e o relatório que prometem todas as linhas do filtro. A consulta precisa
 * terminar a ordem no `id` (sem empate, nenhum lote repete nem pula linha).
 */
export const LOTE_LISTA = 2000;
/** Depois do primeiro lote cheio, quantos são lidos juntos: a planilha de 5 anos esperava 11 lotes um atrás do outro */
const LOTES_JUNTOS = 4;

export async function lerListaInteira<T>(buscar: (janela: { skip: number; take: number }) => Promise<T[]>, take = LOTE_LISTA): Promise<T[]> {
  const todas = [...(await buscar({ skip: 0, take }))];
  let acabou = todas.length < take;
  while (!acabou) {
    const lotes = await Promise.all(Array.from({ length: LOTES_JUNTOS }, (_, i) => buscar({ skip: todas.length + i * take, take })));
    for (const lote of lotes) {
      for (const x of lote) todas.push(x);
      if (lote.length < take) { acabou = true; break; }
    }
  }
  return todas;
}

/**
 * A lista inteira na ordem da tela. Quando a ordem sai da regra (e não do banco), `ids` traz a ordem pronta: lê por lotes de
 * ids, porque uma consulta só com dezenas de milhares de ids passa do limite de parâmetros do banco.
 */
export async function lerNaOrdem<T extends { id: string }>(
  ids: readonly string[] | null, porJanela: (janela: { skip: number; take: number }) => Promise<T[]>, porIds: (ids: string[]) => Promise<T[]>, take = LOTE_LISTA,
): Promise<T[]> {
  if (!ids) return lerListaInteira(porJanela, take);
  const lotes = lotesDeIds(ids, take);
  const todas: T[] = [];
  for (let i = 0; i < lotes.length; i += LOTES_JUNTOS) {
    const juntos = lotes.slice(i, i + LOTES_JUNTOS);
    const lidos = await Promise.all(juntos.map((lote) => porIds(lote)));
    juntos.forEach((lote, k) => {
      const achadas = new Map(lidos[k].map((x) => [x.id, x]));
      for (const id of lote) { const x = achadas.get(id); if (x) todas.push(x); }
    });
  }
  return todas;
}
