"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * De onde a pessoa abriu a TELA CHEIA (components/ui/tela-cheia.tsx): o endereço (com os filtros e a página) e a
 * rolagem da tela no clique ou na tecla que a abriu. O X, o Voltar e o Esc da tela cheia voltam para ela como estava.
 * Fica num arquivo à parte, leve, porque mora em todas as telas (components/layout/largura-conteudo.tsx).
 */
export type Origem = { url: string; rolagem: number };

let origem: Origem | null = null;
let rolagemPendente: Origem | null = null;

const areaDeRolagem = () => (typeof document === "undefined" ? null : document.getElementById("conteudo-scroll"));
export const enderecoAtual = () => window.location.pathname + window.location.search;

/** A origem guardada, se não for a própria tela (aberta por link ou recarregada, não há) */
export function origemDaTela(atual: string): Origem | null {
  return origem && origem.url !== atual ? origem : null;
}

/** Ao voltar para a origem: a rolagem dela é devolvida quando a tela chegar */
export function devolverAoChegar(o: Origem) {
  rolagemPendente = o;
}

function devolverRolagem(alvo: number) {
  // A lista chega depois da navegação: tenta por alguns quadros até a altura dela permitir a posição
  let n = 0;
  const passo = () => {
    const r = areaDeRolagem();
    if (r) r.scrollTop = alvo;
    if (++n < 90 && (!r || Math.abs(r.scrollTop - alvo) > 1)) requestAnimationFrame(passo);
  };
  requestAnimationFrame(passo);
}

/** Guarda a origem a cada clique ou tecla (fora da tela cheia) e devolve a rolagem ao voltar dela */
export function MemoriaDaOrigem() {
  const caminho = usePathname();
  useEffect(() => {
    const guardar = () => {
      if (document.querySelector("[data-tela-cheia]")) return;
      origem = { url: enderecoAtual(), rolagem: areaDeRolagem()?.scrollTop ?? 0 };
    };
    document.addEventListener("pointerdown", guardar, true);
    document.addEventListener("keydown", guardar, true);
    return () => {
      document.removeEventListener("pointerdown", guardar, true);
      document.removeEventListener("keydown", guardar, true);
    };
  }, []);
  useEffect(() => {
    const p = rolagemPendente;
    if (!p || p.url.split("?")[0] !== caminho) return;
    rolagemPendente = null;
    devolverRolagem(p.rolagem);
  }, [caminho]);
  return null;
}
