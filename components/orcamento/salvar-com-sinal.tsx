"use client";

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import { WifiOff } from "lucide-react";

/** Sem sinal nenhum: o pedido nem sai do aparelho, então mandar de novo depois não cria dois */
const semSinal = () => typeof navigator !== "undefined" && navigator.onLine === false;

/**
 * Salvar sem sinal (24/12): o que foi pedido espera e sai sozinho quando o sinal volta, com o mesmo botão que a pessoa tocou.
 * Só quando o aparelho já está sem sinal ao tocar: se o sinal cair no meio, o servidor pode ter gravado, e quem decide é a
 * pessoa. Mudou alguma coisa enquanto esperava: a espera acaba, para não salvar pela metade.
 */
export function useSalvarComSinal<T>(idForm: string | undefined, depois: MutableRefObject<T>) {
  const [esperando, setEsperando] = useState(false);
  const pedido = useRef<T | null>(null);
  /** true = sem sinal: ficou esperando, e o salvar para aqui */
  const esperar = useCallback((seguinte: T) => {
    if (!semSinal()) { setEsperando(false); return false; }
    pedido.current = seguinte;
    setEsperando(true);
    return true;
  }, []);
  useEffect(() => {
    if (!esperando) return;
    const form = idForm ? document.getElementById(idForm) as HTMLFormElement | null : null;
    const voltou = () => { setEsperando(false); depois.current = pedido.current as T; form?.requestSubmit(); };
    const mudou = () => setEsperando(false);
    window.addEventListener("online", voltou);
    form?.addEventListener("input", mudou);
    return () => { window.removeEventListener("online", voltou); form?.removeEventListener("input", mudou); };
  }, [esperando, idForm, depois]);
  return { esperando, esperar };
}

export function FaixaEsperandoSinal() {
  return (
    <p role="status" className="mb-3 flex items-center gap-2 rounded-lg border border-surface-border bg-atencao-claro px-3 py-2 text-sm text-atencao-texto" data-esperando-sinal>
      <WifiOff className="h-4 w-4 shrink-0" aria-hidden />Sem conexão. O orçamento é salvo quando o sinal voltar, com esta tela aberta.
    </p>
  );
}
