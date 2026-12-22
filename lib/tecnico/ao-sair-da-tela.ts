"use client";

import { useEffect, useRef } from "react";

/**
 * Varredura do app (22/12): o app sai da tela no meio da digitação (o celular bloqueia, o técnico troca de app ou
 * fecha) sem o "sair do campo" que grava — o texto ou a medição se perdia. `acao` roda quando a tela fica escondida
 * (visibilitychange) e quando a página fecha (pagehide); a última versão dela, sem registrar de novo.
 */
export function useAoSairDaTela(acao: () => void) {
  const ref = useRef(acao);
  ref.current = acao;
  useEffect(() => {
    const aoEsconder = () => { if (document.visibilityState === "hidden") ref.current(); };
    const aoFechar = () => ref.current();
    document.addEventListener("visibilitychange", aoEsconder);
    window.addEventListener("pagehide", aoFechar);
    return () => { document.removeEventListener("visibilitychange", aoEsconder); window.removeEventListener("pagehide", aoFechar); };
  }, []);
}
