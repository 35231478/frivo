/** Imprimir vários orçamentos e vendas de uma vez */
export const MAX_IMPRIMIR = 50;

/** Os ids da URL, sem repetir e até o máximo, na ordem em que foram marcados */
export function idsParaImprimir(texto: string | undefined): string[] {
  return [...new Set((texto ?? "").split(",").map((i) => i.trim()).filter((i) => /^[\w-]{1,40}$/.test(i)))].slice(0, MAX_IMPRIMIR);
}
