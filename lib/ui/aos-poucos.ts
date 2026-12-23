"use client";

import { startTransition, useEffect, useState } from "react";

/**
 * Lista comprida de linhas pesadas (a Conciliação tem um formulário por lançamento do banco): a tela aparece com as
 * primeiras e completa o resto sozinha, em pedaços, nos intervalos do navegador. Nada fica de fora nem espera um toque;
 * o toque e a digitação passam na frente dos pedaços que faltam. Devolve quantas linhas já desenhar.
 */
export const PRIMEIRAS = 12;
export const PEDACO = 8;

export function useAosPoucos(total: number): number {
  const [quantas, setQuantas] = useState(PRIMEIRAS);
  useEffect(() => {
    if (quantas >= total) return;
    const mais = () => startTransition(() => setQuantas((q) => q + PEDACO));
    // O Safari não tem requestIdleCallback; o prazo garante que a lista completa mesmo com a tela ocupada
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(mais, { timeout: 1_000 });
      return () => window.cancelIdleCallback(id);
    }
    const t = window.setTimeout(mais, 60);
    return () => window.clearTimeout(t);
  }, [quantas, total]);
  return Math.min(quantas, total);
}
