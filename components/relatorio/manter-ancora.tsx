"use client";

import { useEffect } from "react";

const TOQUES = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

/**
 * Relatório único (c): o link antigo da atividade abre o relatório da OS na seção dela (#atividade-<id>). O navegador
 * pula para a seção no carregamento, mas a página ainda muda de altura depois (a foto deitada passa do retrato 3:4 para
 * 4:3 quando chega), e a seção escorregava para fora da tela. Enquanto a página se acomoda, a seção volta ao topo a
 * cada mudança de altura; para no primeiro toque, rolagem ou tecla da pessoa, e de vez depois de `ms`.
 * `noToque`: em vez do carregamento, o toque na lista de equipamentos do alto (o mesmo escorregão, com as fotos chegando).
 */
function segurarSecao(ms: number): (() => void) | undefined {
  const id = decodeURIComponent(window.location.hash.slice(1));
  const alvo = id ? document.getElementById(id) : null;
  if (!alvo) return;
  let parado = false;
  const ir = () => { if (!parado) alvo.scrollIntoView({ block: "start" }); };
  const parar = () => { parado = true; };
  TOQUES.forEach((e) => window.addEventListener(e, parar, { passive: true, once: true }));
  const observador = new ResizeObserver(ir);
  observador.observe(document.body);
  ir();
  const fim = window.setTimeout(() => { parado = true; observador.disconnect(); }, ms);
  return () => {
    parado = true;
    observador.disconnect();
    window.clearTimeout(fim);
    TOQUES.forEach((e) => window.removeEventListener(e, parar));
  };
}

export function ManterAncora({ ms = 6000, noToque = false }: { ms?: number; noToque?: boolean }) {
  useEffect(() => {
    if (!noToque) return segurarSecao(ms);
    let soltar: (() => void) | undefined;
    const mudou = () => { soltar?.(); soltar = segurarSecao(ms); };
    window.addEventListener("hashchange", mudou);
    return () => { window.removeEventListener("hashchange", mudou); soltar?.(); };
  }, [ms, noToque]);
  return null;
}
