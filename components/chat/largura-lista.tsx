"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import {
  CHAVE_LARGURA_LISTA, LARGURA_LISTA_MAX, LARGURA_LISTA_MIN, LARGURA_LISTA_PADRAO, larguraPelaTecla, lerLarguraLista, limitarLarguraLista,
} from "@/lib/chat/largura-lista";

function guardar(px: number) {
  try {
    if (px === LARGURA_LISTA_PADRAO) window.localStorage.removeItem(CHAVE_LARGURA_LISTA);
    else window.localStorage.setItem(CHAVE_LARGURA_LISTA, String(px));
  } catch { /* modo privado ou armazenamento bloqueado: vale só nesta visita */ }
}

/**
 * A largura da lista das Conversas: começa no padrão (o servidor não conhece o navegador) e, ao montar, lê a guardada.
 * `definir` muda na tela; `fixar` muda e guarda (ao soltar o arraste ou ao usar o teclado).
 */
export function useLarguraLista() {
  const [largura, setLargura] = useState(LARGURA_LISTA_PADRAO);
  useEffect(() => {
    let guardada: string | null = null;
    try { guardada = window.localStorage.getItem(CHAVE_LARGURA_LISTA); } catch { /* sem armazenamento: o padrão */ }
    setLargura(lerLarguraLista(guardada));
  }, []);
  const fixar = useCallback((px: number) => {
    const v = limitarLarguraLista(px);
    setLargura(v);
    guardar(v);
  }, []);
  return { largura, definir: setLargura, fixar };
}

/**
 * A divisória entre a lista e a conversa (só no computador): arrastar muda a largura; setas, Home e End também;
 * dois cliques voltam ao padrão.
 */
export function DivisoriaLista({ largura, definir, fixar }: { largura: number; definir: (px: number) => void; fixar: (px: number) => void }) {
  const [arrastando, setArrastando] = useState(false);
  const larguraRef = useRef(largura);
  larguraRef.current = largura;

  function iniciar(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    const inicioX = e.clientX;
    const inicio = larguraRef.current;
    let ultimo = inicio;
    setArrastando(true);
    const mover = (ev: PointerEvent) => {
      ultimo = limitarLarguraLista(inicio + ev.clientX - inicioX);
      definir(ultimo);
    };
    const soltar = () => {
      window.removeEventListener("pointermove", mover);
      window.removeEventListener("pointerup", soltar);
      window.removeEventListener("pointercancel", soltar);
      setArrastando(false);
      fixar(ultimo);
    };
    window.addEventListener("pointermove", mover);
    window.addEventListener("pointerup", soltar);
    window.addEventListener("pointercancel", soltar);
  }

  return (
    <div role="separator" aria-orientation="vertical" aria-label="Largura da lista de conversas" tabIndex={0} data-divisoria-lista
      aria-valuenow={largura} aria-valuemin={LARGURA_LISTA_MIN} aria-valuemax={LARGURA_LISTA_MAX} title="Arrastar para mudar a largura; dois cliques voltam ao padrão"
      onPointerDown={iniciar} onDoubleClick={() => fixar(LARGURA_LISTA_PADRAO)}
      onKeyDown={(e) => { const v = larguraPelaTecla(largura, e.key); if (v !== null) { e.preventDefault(); fixar(v); } }}
      className={cn("hidden lg:block absolute top-0 -right-1 z-10 h-full w-2 cursor-col-resize touch-none select-none hover:bg-primary-300/60 focus-visible:outline-none focus-visible:bg-primary-400",
        arrastando && "bg-primary-400")} />
  );
}
