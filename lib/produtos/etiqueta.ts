/**
 * Frente F (item 4): a etiqueta de produto. O máximo por impressão (os ids vão na URL) e os tamanhos da etiqueta.
 */
export const MAX_ETIQUETAS_PRODUTO = 300;

/** Largura × altura em cm */
export const TAMANHOS_ETIQUETA_PRODUTO = {
  "5x3": { w: 5, h: 3, rotulo: "5 × 3 cm (gôndola pequena)" },
  "7x4": { w: 7, h: 4, rotulo: "7 × 4 cm" },
  "10x5": { w: 10, h: 5, rotulo: "10 × 5 cm (prateleira)" },
} as const;
export type TamanhoEtiquetaProduto = keyof typeof TAMANHOS_ETIQUETA_PRODUTO;

/** A URL da impressão para estes produtos (no máximo MAX_ETIQUETAS_PRODUTO) */
export const hrefEtiquetasProduto = (ids: string[]) => `/configuracoes/produtos/etiquetas?ids=${ids.slice(0, MAX_ETIQUETAS_PRODUTO).map(encodeURIComponent).join(",")}`;
