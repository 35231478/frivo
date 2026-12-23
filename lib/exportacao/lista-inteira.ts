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
