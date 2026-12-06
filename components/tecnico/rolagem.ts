/**
 * Hotfix iPhone (06/12): no app do técnico quem rola é a área do app (`[data-rolagem-app]`, em app-tecnico.tsx), não a
 * página. No iPhone instalado (PWA), com a página rolando, as barras fixas de baixo (ações do equipamento e navegação)
 * subiam junto ao chegar no fim da lista, deixando uma faixa vazia embaixo, e a lista passava atrás do relógio. Com a
 * página parada e só a área do app rolando (sem o "elástico" que arrasta o resto), as barras ficam coladas embaixo.
 * Fora do app (escritório, testes que montam uma tela solta) não há a área: vale a rolagem da janela, como antes.
 */
export const SELETOR_ROLAGEM_APP = "[data-rolagem-app]";

/** A área que rola no app do técnico (null fora dele) */
export function areaDeRolagem(): HTMLElement | null {
  return typeof document === "undefined" ? null : document.querySelector<HTMLElement>(SELETOR_ROLAGEM_APP);
}

/** Quanto a tela está rolada agora */
export function posicaoDaRolagem(): number {
  const area = areaDeRolagem();
  return area ? area.scrollTop : typeof window === "undefined" ? 0 : window.scrollY;
}

/** Rola a tela até `top` (0 = o alto) */
export function rolarAte(top: number): void {
  const area = areaDeRolagem();
  if (!area) { window.scrollTo({ top }); return; }
  if (typeof area.scrollTo === "function") area.scrollTo({ top });
  else area.scrollTop = top;
}

/** Acompanha a rolagem da tela; devolve o "parar" */
export function aoRolar(fn: () => void): () => void {
  const alvo: HTMLElement | Window = areaDeRolagem() ?? window;
  alvo.addEventListener("scroll", fn, { passive: true });
  return () => alvo.removeEventListener("scroll", fn);
}
