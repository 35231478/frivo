/**
 * Conversas (PR 7 da varredura do operacional): a largura da coluna da lista no computador, que quem usa arrasta e o
 * navegador lembra. Pura: valida o que veio do localStorage (qualquer coisa torta vira o padrão) e limita o arraste.
 */

/** A chave no localStorage (preferência deste navegador, como a altura dos dias do calendário) */
export const CHAVE_LARGURA_LISTA = "frivo:conversas:largura-lista";
/** 22rem: a largura de sempre */
export const LARGURA_LISTA_PADRAO = 352;
export const LARGURA_LISTA_MIN = 256;
export const LARGURA_LISTA_MAX = 560;
/** Quanto cada seta do teclado move a divisória */
export const PASSO_LARGURA_LISTA = 16;

/** Limita ao intervalo aceito (arredondado ao pixel) */
export function limitarLarguraLista(px: number): number {
  if (!Number.isFinite(px)) return LARGURA_LISTA_PADRAO;
  return Math.min(LARGURA_LISTA_MAX, Math.max(LARGURA_LISTA_MIN, Math.round(px)));
}

/** O valor guardado (texto do localStorage, ou nada): número válido dentro do intervalo; o resto vira o padrão */
export function lerLarguraLista(guardado: unknown): number {
  const n = typeof guardado === "string" && /^\d{2,4}$/.test(guardado.trim()) ? Number(guardado.trim()) : NaN;
  return Number.isFinite(n) ? limitarLarguraLista(n) : LARGURA_LISTA_PADRAO;
}

/** A tecla na divisória: setas movem um passo, Home e End vão aos limites; outra tecla não muda nada (null) */
export function larguraPelaTecla(atual: number, tecla: string): number | null {
  switch (tecla) {
    case "ArrowLeft": return limitarLarguraLista(atual - PASSO_LARGURA_LISTA);
    case "ArrowRight": return limitarLarguraLista(atual + PASSO_LARGURA_LISTA);
    case "Home": return LARGURA_LISTA_MIN;
    case "End": return LARGURA_LISTA_MAX;
    default: return null;
  }
}
