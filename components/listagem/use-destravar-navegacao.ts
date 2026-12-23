"use client";

import { useEffect, useReducer } from "react";

/** De quanto em quanto tempo a tela se atualiza enquanto espera a resposta */
export const DESTRAVAR_MS = 1500;

/**
 * A lista com o painel do registro por cima (`@camada`) é uma rota em duas partes, e a troca de filtro pede as duas ao
 * mesmo tempo. Às vezes (3 em 30 cliques na internet lenta), o Next recebe as duas respostas e não desenha a tela nova:
 * o indicador girava até a pessoa clicar em outra coisa. Qualquer atualização de estado faz o React retomar o que estava
 * parado; por isso, enquanto a navegação está pendente, a lista se atualiza sozinha.
 */
export function useDestravarNavegacao(pendente: boolean) {
  const [, atualizar] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!pendente) return;
    const t = setInterval(atualizar, DESTRAVAR_MS);
    return () => clearInterval(t);
  }, [pendente]);
}
