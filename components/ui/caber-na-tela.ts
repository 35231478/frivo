"use client";

import { useEffect, type RefObject } from "react";
import { FOLGA_FLUTUANTE } from "@/lib/ui/flutuante";

/** O que já está preso no pé da tela abaixo de lg (Início, OS, Agenda...): a lista para acima dele */
const alturaDaBarraDeBaixo = () => document.querySelector("[data-barra-de-baixo]")?.getBoundingClientRect().height ?? 0;

function areaQueRola(e: HTMLElement): HTMLElement | null {
  for (let p = e.parentElement; p; p = p.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
  }
  return null;
}

/**
 * A lista que abre embaixo de um campo (seletor com busca, cliente, código, "Mais filtros") aparece inteira. No tablet e no
 * notebook baixo ela abria abaixo da borda da tela, e o menu preso à direita de um botão da esquerda saía pela esquerda.
 *  - de lado: anda o que faltar para dentro da tela;
 *  - para baixo: `encolhe` limita a altura (a lista rola por dentro); sem ele, a página ou a janela rola o que faltar, sem
 *    tirar da vista o campo que abriu. Com o teclado do aparelho aberto, a conta é com o que sobrou da tela.
 */
export function useCaberNaTela(ref: RefObject<HTMLElement | null>, aberto: boolean, encolhe = false) {
  useEffect(() => {
    const lista = ref.current;
    if (!aberto || !lista) return;
    const ajustar = () => {
      lista.style.removeProperty("translate");
      if (encolhe) lista.style.removeProperty("max-height");
      const r = lista.getBoundingClientRect();
      if (!r.width) return;
      const passa = Math.max(0, r.right - (window.innerWidth - FOLGA_FLUTUANTE));
      const lado = r.left - passa < FOLGA_FLUTUANTE ? FOLGA_FLUTUANTE - r.left : -passa;
      if (lado) lista.style.setProperty("translate", `${lado}px 0`);
      const vv = window.visualViewport;
      const rola = areaQueRola(lista);
      const pe = Math.min(window.innerHeight - alturaDaBarraDeBaixo(), vv ? vv.offsetTop + vv.height : Infinity, rola && !encolhe ? rola.getBoundingClientRect().bottom : Infinity) - FOLGA_FLUTUANTE;
      if (encolhe) {
        if (r.bottom > pe) lista.style.setProperty("max-height", `${Math.max(120, pe - r.top)}px`);
        return;
      }
      if (r.bottom <= pe || !rola) return;
      const campo = lista.parentElement?.getBoundingClientRect() ?? r;
      const topo = Math.max(0, rola.getBoundingClientRect().top) + FOLGA_FLUTUANTE;
      rola.scrollTop += Math.max(0, Math.min(r.bottom - pe, campo.top - topo));
    };
    ajustar();
    window.visualViewport?.addEventListener("resize", ajustar);
    return () => window.visualViewport?.removeEventListener("resize", ajustar);
  }, [aberto, encolhe, ref]);
}
