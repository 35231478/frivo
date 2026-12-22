"use client";

import { useEffect, useRef } from "react";

/**
 * VO-34 (varredura de 22/12): em 390, a ficha aberta já numa aba do fim (`?aba=historico`, o atalho de outra
 * tela) deixava essa aba fora da faixa rolável: a pessoa não via em que aba estava.
 *
 * Rola só a faixa de abas, na horizontal, até a aba ativa caber inteira (com uma folga). Não usa
 * `scrollIntoView`, que também rolaria a página na vertical. Sem rolagem lateral (1440 com poucas abas), não faz nada.
 */
export function rolarAbaAtivaParaDentro(faixa: HTMLElement | null, folga = 16) {
  if (!faixa || faixa.scrollWidth <= faixa.clientWidth) return;
  const aba = faixa.querySelector<HTMLElement>('[aria-current="page"],[aria-selected="true"]');
  if (!aba) return;
  const f = faixa.getBoundingClientRect();
  const a = aba.getBoundingClientRect();
  if (a.left < f.left) faixa.scrollLeft += a.left - f.left - folga;
  else if (a.right > f.right) faixa.scrollLeft += a.right - f.right + folga;
}

/** A faixa de abas que acompanha a aba ativa: ao abrir a tela e a cada troca de aba */
export function useFaixaDeAbas<T extends HTMLElement>(ativa: string) {
  const ref = useRef<T>(null);
  useEffect(() => { rolarAbaAtivaParaDentro(ref.current); }, [ativa]);
  return ref;
}
