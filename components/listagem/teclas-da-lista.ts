"use client";

/**
 * LISTAS só com o teclado: "/" vai à pesquisa; dela, ↓ entra na lista (Selecionar todos desta página) e ↑ ↓ andam pelas
 * linhas; Espaço marca, ↑ na primeira volta à pesquisa. Na conciliação, a parada de cada par é o Conciliar (ou a
 * categoria, quando ainda falta), e Ctrl+Enter concilia o par em que se está. Na categoria que falta, com a lista fechada,
 * a seta segue para o par vizinho: quem abre a lista ali é a letra, o Enter ou o Espaço. Só no computador.
 */
import { useEffect } from "react";

const PARADAS = "[data-selecao-pagina], [data-selecao-linha], [data-parada-lista]";
const computador = () => !!window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;
const visivel = (el: HTMLElement) => el.getClientRects().length > 0;

/** O que recebe o foco numa parada: ela mesma ou, no par que ainda não dá para conciliar, o campo que falta */
function focoDaParada(el: HTMLElement): HTMLElement | null {
  if (!(el as HTMLButtonElement).disabled) return el;
  const falta = el.closest("[data-par]")?.querySelector<HTMLElement>("[data-falta-no-par] :is(input, select, button):not([disabled])");
  return falta && visivel(falta) ? falta : null;
}
const paradas = (alvo: HTMLElement) => {
  const lugar = alvo.closest('[role="dialog"]') ?? document;
  return [...lugar.querySelectorAll<HTMLElement>(PARADAS)].filter((el) => visivel(el) && !!focoDaParada(el));
};
const focar = (el: HTMLElement | null | undefined) => { el?.focus({ preventScroll: true }); el?.scrollIntoView?.({ block: "nearest" }); };

/** A tecla é da lista? Devolve true quando tratou */
export function teclaDaLista(e: KeyboardEvent): boolean {
  const alvo = e.target as HTMLElement | null;
  if (e.defaultPrevented || e.isComposing || e.altKey || e.shiftKey || !alvo?.matches || !computador()) return false;
  if (e.key === "Enter") {
    const par = alvo.closest<HTMLElement>("[data-par]"), conciliar = par?.querySelector<HTMLButtonElement>("[data-parada-lista]");
    // A tecla presa não concilia o par seguinte
    if (e.repeat && alvo === conciliar) { e.preventDefault(); return true; }
    if (!(e.ctrlKey || e.metaKey) || !conciliar) return false;
    e.preventDefault();
    if (!e.repeat && !conciliar.disabled) { focar(conciliar); conciliar.click(); }
    return true;
  }
  if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || e.ctrlKey || e.metaKey) return false;
  const daBusca = alvo.matches("[data-busca]"), lista = daBusca || alvo.matches(PARADAS) ? paradas(alvo) : [];
  if (daBusca) {
    // A pesquisa com sugestões abertas anda nelas
    if (e.key !== "ArrowDown" || alvo.getAttribute("aria-expanded") === "true") return false;
    const primeira = lista.find((el) => alvo.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    if (!primeira) return false;
    e.preventDefault(); focar(focoDaParada(primeira));
    return true;
  }
  const i = lista.indexOf(alvo);
  if (i < 0) return false;
  e.preventDefault();
  if (e.key === "ArrowUp" && i === 0) focar([...document.querySelectorAll<HTMLElement>("[data-busca]")].filter(visivel).at(-1));
  else { const vai = lista[i + (e.key === "ArrowDown" ? 1 : -1)]; if (vai) focar(focoDaParada(vai)); }
  return true;
}

/** O campo que falta no par, com a lista fechada: a seta é dos pares (antes, abria a lista e não passava dali) */
const campoDaParada = (alvo: EventTarget | null): alvo is HTMLElement => alvo instanceof HTMLElement && alvo.tagName === "BUTTON"
  && alvo.getAttribute("aria-expanded") !== "true" && !!alvo.closest("[data-falta-no-par]") && !!alvo.closest("[data-par]");
/** Na captura: antes de o campo abrir a lista dele com a seta. Devolve true quando andou */
export function setaNoCampoDaParada(e: KeyboardEvent): boolean {
  if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || !campoDaParada(e.target) || !computador()) return false;
  const alvo = e.target, lista = paradas(alvo), i = lista.findIndex((el) => focoDaParada(el) === alvo);
  if (i < 0) return false;
  e.preventDefault(); e.stopPropagation();
  if (e.key === "ArrowUp" && i === 0) focar([...document.querySelectorAll<HTMLElement>("[data-busca]")].filter(visivel).at(-1));
  else { const vai = lista[i + (e.key === "ArrowDown" ? 1 : -1)]; if (vai) focar(focoDaParada(vai)); }
  return true;
}

let ligadas = 0;
const ouvir = (e: KeyboardEvent) => { teclaDaLista(e); };
const ouvirAntes = (e: KeyboardEvent) => { setaNoCampoDaParada(e); };
/** Uma escuta só, enquanto houver uma lista com pesquisa na tela (CampoBusca) */
export function useTeclasDaLista() {
  useEffect(() => {
    if (ligadas++ === 0) { document.addEventListener("keydown", ouvir); document.addEventListener("keydown", ouvirAntes, true); }
    return () => { if (--ligadas === 0) { document.removeEventListener("keydown", ouvir); document.removeEventListener("keydown", ouvirAntes, true); } };
  }, []);
}

/**
 * Conciliado, o par sai da lista e o foco cairia na página: vai ao par que ficou no lugar dele. Chamar antes de gravar (o
 * botão apaga enquanto grava e perde o foco); a função devolvida segue para o próximo ou, na recusa, volta ao mesmo par.
 */
export function focoDaConciliacao(id: string): (conciliou: boolean) => void {
  const pares = () => [...document.querySelectorAll<HTMLElement>("[data-par]")];
  const achar = (qual: string | undefined) => pares().find((p) => p.dataset.par === qual);
  const parar = (par: HTMLElement | undefined) => {
    const parada = par?.querySelector<HTMLElement>("[data-parada-lista]");
    focar(parada ? focoDaParada(parada) : [...document.querySelectorAll<HTMLElement>("[data-busca]")].filter(visivel).at(-1));
  };
  if (!computador() || !achar(id)?.contains(document.activeElement)) return () => {};
  const eu = pares().findIndex((p) => p.dataset.par === id);
  const depois = pares().slice(eu + 1).map((p) => p.dataset.par);
  return (conciliou) => {
    const ate = Date.now() + 8000;
    const tentar = () => {
      const ativo = document.activeElement;
      if (ativo && ativo !== document.body && ativo.getClientRects().length > 0 && !achar(id)?.contains(ativo)) return;
      if (!conciliou) { parar(achar(id)); return; }
      if (achar(id)) { if (Date.now() < ate) setTimeout(tentar, 80); return; }
      parar(pares().find((p) => depois.includes(p.dataset.par)) ?? pares()[0]);
    };
    setTimeout(tentar, 80);
  };
}
