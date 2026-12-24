/**
 * A folha de etiquetas (A4 em pé, margem de 1 cm): quantas colunas e linhas cabem no tamanho escolhido. O tamanho manda:
 * se a quantidade por página não cabe, a folha leva menos etiquetas, e o QR nunca é espremido (deformado, a câmera não lê).
 */
export const MARGEM_ETIQUETAS_CM = 0.3;
export const VAO_ETIQUETAS_CM = 0.4;
const UTIL_LARGURA_CM = 19;
const UTIL_ALTURA_CM = 27.7;
/** O menor texto ao lado do QR que ainda se lê */
const TEXTO_LATERAL_CM = 1.9;
/** px para cm na impressão (96 px = 2,54 cm) */
const PX = 2.54 / 96;
/** A logo ocupa a altura dela e o espaço até o texto */
export const LOGO_ETIQUETA_CM = 0.6;

export const fonteDaEtiqueta = (cm: number) => (cm <= 3 ? 7 : cm <= 5 ? 9 : 11);

/** Nome da empresa e do equipamento: até 2 linhas, para um nome longo não empurrar a etiqueta de baixo para outra folha */
export const MAX_LINHAS_NOME = 2;
/** Quantas linhas o texto ocupa numa largura (letra média de 0,58 do tamanho), no máximo `max` */
export const linhasDoTexto = (texto: string | null | undefined, larguraCm: number, fonte: number, max = MAX_LINHAS_NOME) =>
  !texto?.trim() ? 0 : Math.min(max, Math.ceil((texto.trim().length * fonte * 0.58 * PX) / larguraCm));

export function folhaDeEtiquetas({ cm, layout, colunas, porPagina, linhasDeTexto, logo = false }: {
  cm: number; layout: "centro" | "lateral"; colunas: number; porPagina: number;
  /** Quantas linhas de dados a etiqueta leva */
  linhasDeTexto: number;
  logo?: boolean;
}): { colunas: number; porFolha: number; cabeOPedido: boolean } {
  const borda = 0.06;
  const largura = cm + 2 * MARGEM_ETIQUETAS_CM + borda + (layout === "lateral" ? 0.25 + TEXTO_LATERAL_CM : 0);
  // entrelinha de 1,3
  const texto = linhasDeTexto * fonteDaEtiqueta(cm) * 1.3 * PX + (logo ? LOGO_ETIQUETA_CM + 2 * PX : 0);
  const altura = 2 * MARGEM_ETIQUETAS_CM + borda + (layout === "centro" ? cm + (texto ? 0.25 + texto : 0) : Math.max(cm, texto));
  const cabem = (util: number, item: number) => Math.max(1, Math.floor((util + VAO_ETIQUETAS_CM) / (item + VAO_ETIQUETAS_CM)));
  const cols = Math.min(colunas, cabem(UTIL_LARGURA_CM, largura));
  const porFolha = Math.min(porPagina, cols * cabem(UTIL_ALTURA_CM, altura));
  return { colunas: cols, porFolha, cabeOPedido: porFolha === porPagina };
}
