"use client";

/**
 * MENUS pelo teclado (as ações ▾, as Ações em lote, a seta do Salvar): o menu aberto com Enter, Espaço ou ↓ já entra no
 * primeiro item; ↑ ↓ Home End andam; a letra pula para o item que começa com ela; Tab fecha. Ao fechar, o foco volta ao
 * botão. Aberto com o mouse, o foco fica no botão e a primeira seta entra na lista.
 */
import { useEffect, useLayoutEffect, type RefObject } from "react";

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const itensDe = (menu: HTMLElement | null) => [...(menu?.querySelectorAll<HTMLElement>("[role=menuitem]:not([aria-disabled=true]):not([disabled])") ?? [])]
  .filter((el) => el.getClientRects().length > 0);
const peloTeclado = (botao: HTMLElement | null) => { try { return !!botao?.matches(":focus-visible"); } catch { return false; } };

/** `pronto`: o menu já está na tela (o que abre em portal só aparece depois de achar a posição) */
export function useMenuTeclado(menu: RefObject<HTMLElement | null>, botao: RefObject<HTMLElement | null>, pronto: boolean, fechar: () => void) {
  useEffect(() => {
    if (!pronto) return;
    if (peloTeclado(botao.current)) itensDe(menu.current)[0]?.focus({ preventScroll: true });
    const tecla = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const alvo = e.target as HTMLElement;
      if (!menu.current?.contains(alvo) && alvo !== botao.current) return;
      if (e.key === "Tab") { botao.current?.focus({ preventScroll: true }); fechar(); return; }
      const itens = itensDe(menu.current), i = itens.indexOf(document.activeElement as HTMLElement);
      if (!itens.length) return;
      let vai: HTMLElement | undefined;
      if (e.key === "ArrowDown") vai = itens[(i + 1) % itens.length];
      else if (e.key === "ArrowUp") vai = itens[i <= 0 ? itens.length - 1 : i - 1];
      else if (e.key === "Home") vai = itens[0];
      else if (e.key === "End") vai = itens[itens.length - 1];
      else if (e.key.length === 1 && e.key !== " ") vai = [...itens.slice(i + 1), ...itens.slice(0, i + 1)].find((x) => semAcento(x.textContent ?? "").startsWith(semAcento(e.key)));
      else return;
      e.preventDefault();
      vai?.focus();
    };
    // Na captura: antes da tela em volta, que também escuta as setas e o Tab
    document.addEventListener("keydown", tecla, true);
    return () => document.removeEventListener("keydown", tecla, true);
  }, [pronto]); // eslint-disable-line react-hooks/exhaustive-deps
  // Ao fechar, antes de qualquer janela abrir: ela guarda este foco para devolver
  useLayoutEffect(() => {
    if (!pronto) return;
    const lista = menu.current;
    return () => {
      const ativo = document.activeElement;
      if (!ativo || ativo === document.body || lista?.contains(ativo)) botao.current?.focus({ preventScroll: true });
    };
  }, [pronto]); // eslint-disable-line react-hooks/exhaustive-deps
}
