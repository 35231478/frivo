"use client";

import { useEffect } from "react";
import { areaVisivelDe, ehCampoDeTexto } from "@/lib/tecnico/area-visivel";

/** Abaixo disto (telefone deitado) não cabem o título, um campo e o rodapé: a janela continua na altura toda e rola */
export const ALTURA_MINIMA_PX = 320;
const VARIAVEIS = ["--altura-visivel", "--topo-visivel"] as const;

/**
 * O teclado do aparelho não encolhe a página, só a área visível: o rodapé das janelas (Salvar, Receber) e o campo da
 * conversa ficavam atrás dele. Com o teclado aberto, a raiz ganha `data-teclado` e as medidas do que sobrou da tela, e
 * app/globals.css põe a casca do escritório e as camadas de tela inteira nesse espaço. O app do colaborador tem a regra dele.
 */
export function useAlturaDoTeclado() {
  useEffect(() => {
    if (!window.matchMedia?.("(pointer: coarse)").matches) return;
    const raiz = document.documentElement;
    const limpar = () => { delete raiz.dataset.teclado; for (const v of VARIAVEIS) raiz.style.removeProperty(v); };
    const medir = () => {
      const a = areaVisivelDe(window, ehCampoDeTexto(document.activeElement));
      if (!a.teclado || a.altura < ALTURA_MINIMA_PX) return limpar();
      raiz.style.setProperty("--altura-visivel", `${a.altura}px`);
      raiz.style.setProperty("--topo-visivel", `${a.deslocamento}px`);
      raiz.dataset.teclado = "";
    };
    // Na troca de campo, o foco passa um instante pela página: a conta espera ele chegar
    let espera: ReturnType<typeof setTimeout> | undefined;
    const comFoco = () => { clearTimeout(espera); espera = setTimeout(medir, 60); };
    const vv = window.visualViewport;
    vv?.addEventListener("resize", medir);
    vv?.addEventListener("scroll", medir);
    document.addEventListener("focusin", comFoco);
    document.addEventListener("focusout", comFoco);
    return () => {
      clearTimeout(espera);
      vv?.removeEventListener("resize", medir);
      vv?.removeEventListener("scroll", medir);
      document.removeEventListener("focusin", comFoco);
      document.removeEventListener("focusout", comFoco);
      limpar();
    };
  }, []);
}
