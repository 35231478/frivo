"use client";

import { useEffect } from "react";

const DIGITA = 'input:not([type="checkbox"], [type="radio"], [type="file"], [type="range"], [type="color"], [type="hidden"]), textarea, [contenteditable="true"]';
/** Espaço entre o campo e o que está embaixo dele (o rodapé da janela ou o teclado) */
const RESPIRO = 12;
/** O teclado do aparelho sobe em etapas: a conta espera ele parar */
const ESPERA_MS = 120;

function areaQueRola(e: HTMLElement): HTMLElement | null {
  for (let p = e.parentElement; p; p = p.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

/**
 * Deixa o campo em foco à vista: acima do teclado do aparelho e acima do rodapé preso da janela (Cancelar, Salvar). O
 * navegador rola até o campo aparecer na tela, mas não sabe do rodapé, que fica por cima do último campo.
 */
export function deixarCampoAVista(campo: Element | null) {
  if (!(campo instanceof HTMLElement) || !campo.matches(DIGITA)) return;
  const rola = areaQueRola(campo);
  if (!rola) return;
  const vv = window.visualViewport;
  const area = rola.getBoundingClientRect();
  const topo = Math.max(area.top, vv?.offsetTop ?? 0);
  const pe = Math.min(area.bottom, vv ? vv.offsetTop + vv.height : window.innerHeight);
  let r = campo.getBoundingClientRect();
  // A pesquisa com a lista aberta vai para o topo: entre ela e o teclado é que cabem os nomes para escolher
  const comLista = campo.getAttribute("role") === "combobox" && campo.getAttribute("aria-expanded") === "true";
  if (comLista && "teclado" in document.documentElement.dataset) rola.scrollTop += Math.max(0, r.top - topo - RESPIRO);
  else if (r.bottom + RESPIRO > pe) rola.scrollTop += Math.min(r.bottom + RESPIRO - pe, r.top - topo - RESPIRO);
  else if (r.top < topo) rola.scrollTop -= topo - r.top + RESPIRO;
  // O rodapé preso fica dentro da área que rola: o que está por cima do campo diz quanto falta
  r = campo.getBoundingClientRect();
  const porCima = document.elementFromPoint?.(r.left + r.width / 2, r.bottom - 3);
  const preso = porCima && !campo.contains(porCima) && !porCima.contains(campo) ? elementoPreso(porCima) : null;
  if (preso) rola.scrollTop += Math.max(0, r.bottom + RESPIRO - preso.getBoundingClientRect().top);
}

function elementoPreso(e: Element): Element | null {
  for (let p: Element | null = e; p; p = p.parentElement) if (/sticky|fixed/.test(getComputedStyle(p).position)) return p;
  return null;
}

/**
 * Na tela de toque, a cada campo tocado e a cada vez que o teclado sobe. Com mouse, nada. O foco que a tela cheia põe no
 * primeiro campo ao abrir (data-foco-inicial, components/ui/tela-cheia.tsx) não é toque: a tela abre no topo.
 */
export function useCampoAVista() {
  useEffect(() => {
    if (!window.matchMedia?.("(pointer: coarse)").matches) return;
    let espera: ReturnType<typeof setTimeout> | undefined;
    const depois = () => { clearTimeout(espera); espera = setTimeout(() => deixarCampoAVista(document.activeElement), ESPERA_MS); };
    const comFoco = (e: FocusEvent) => { if (e.target instanceof Element && e.target.hasAttribute("data-foco-inicial")) clearTimeout(espera); else depois(); };
    document.addEventListener("focusin", comFoco);
    window.visualViewport?.addEventListener("resize", depois);
    return () => { clearTimeout(espera); document.removeEventListener("focusin", comFoco); window.visualViewport?.removeEventListener("resize", depois); };
  }, []);
}
