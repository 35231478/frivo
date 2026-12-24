"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import type { FiltrosAtividades } from "@/components/listagem/filtros-atividades";

/** O filtro de cada tela, enquanto o Frivo está aberto nesta aba do navegador */
const escolhidos = new Map<string, FiltrosAtividades>();

/** Só para os testes: cada um começa sem filtro */
export const esquecerFiltrosDoDia = () => escolhidos.clear();

const useAntesDePintar = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * LINHA DO TEMPO e MAPA: trocar o dia monta a tela de novo, e o filtro escolhido continua (também ao abrir uma OS e voltar).
 * Volta antes de a tela ser pintada: a lista sem filtro não chega a aparecer.
 */
export function useFiltroQueContinua(tela: string, filtros: FiltrosAtividades, aplicar: (f: FiltrosAtividades) => void) {
  const montada = useRef(false);
  useAntesDePintar(() => {
    if (montada.current) { escolhidos.set(tela, filtros); return; }
    montada.current = true;
    const guardado = escolhidos.get(tela);
    if (guardado) aplicar(guardado);
  }, [tela, filtros, aplicar]);
}
