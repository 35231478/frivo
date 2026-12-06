"use client";

import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Hotfix câmera (iPhone, 06/12): a câmera ao vivo abre de dentro de rodapés com desfoque (backdrop-blur), e o desfoque
 * faz do rodapé a caixa dos filhos "fixed": a câmera ficava presa numa faixa no pé da tela, sob a barra de navegação,
 * sem o disparo. Aqui ela vai direto para o <body> (fora de qualquer rodapé), a barra de navegação some enquanto está
 * aberta (html[data-tela-cheia], em globals.css) e o fundo não rola.
 */
let abertas = 0;
let overflowAntes = "";

export function TelaCheia({ children }: { children: ReactNode }) {
  useEffect(() => {
    const html = document.documentElement;
    if (abertas++ === 0) {
      overflowAntes = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      html.setAttribute("data-tela-cheia", "");
    }
    return () => {
      if (--abertas === 0) {
        document.body.style.overflow = overflowAntes;
        html.removeAttribute("data-tela-cheia");
      }
    };
  }, []);
  if (typeof document === "undefined") return <>{children}</>;
  return createPortal(children, document.body);
}
