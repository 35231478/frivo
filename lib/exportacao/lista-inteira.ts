/**
 * A LISTA INTEIRA, em lotes: para a planilha e o relatório que prometem todas as linhas do filtro. A consulta precisa
 * terminar a ordem no `id` (sem empate, nenhum lote repete nem pula linha).
 */
export const LOTE_LISTA = 2000;

export async function lerListaInteira<T>(buscar: (janela: { skip: number; take: number }) => Promise<T[]>, take = LOTE_LISTA): Promise<T[]> {
  const todas: T[] = [];
  for (;;) {
    const lote = await buscar({ skip: todas.length, take });
    for (const x of lote) todas.push(x);
    if (lote.length < take) return todas;
  }
}

/**
 * A lista inteira na ordem da tela. Quando a ordem sai da regra (e não do banco), `ids` traz a ordem pronta: lê por lotes de
 * ids, porque uma consulta só com dezenas de milhares de ids passa do limite de parâmetros do banco.
 */
export async function lerNaOrdem<T extends { id: string }>(
  ids: readonly string[] | null, porJanela: (janela: { skip: number; take: number }) => Promise<T[]>, porIds: (ids: string[]) => Promise<T[]>, take = LOTE_LISTA,
): Promise<T[]> {
  if (!ids) return lerListaInteira(porJanela, take);
  const todas: T[] = [];
  for (let i = 0; i < ids.length; i += take) {
    const lote = ids.slice(i, i + take);
    const achadas = new Map((await porIds(lote)).map((x) => [x.id, x]));
    for (const id of lote) { const x = achadas.get(id); if (x) todas.push(x); }
  }
  return todas;
}
