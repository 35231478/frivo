"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Filtro de uma lista do portal na URL e na sessão do navegador (PC-26): a lista chega inteira do servidor e o filtro
 * roda na tela; o que foi escolhido vai para a URL sem recarregar (voltar do detalhe devolve a mesma lista) e para a
 * sessão do navegador (o link da lista no menu ou no "Voltar" do detalhe volta ao último filtro).
 *
 * `inicial` vem do servidor (os parâmetros da URL); `padrao` é o valor que não vai para a URL.
 */
export function useFiltroPortal<T extends Record<string, string>>(chave: string, inicial: Partial<T>, padrao: T) {
  const [valores, setValores] = useState<T>(() => ({ ...padrao, ...limpo(inicial) }));
  const pronto = useRef(false);

  // Abriu a lista sem filtro na URL: volta o último desta sessão do navegador
  useEffect(() => {
    if (pronto.current) return;
    pronto.current = true;
    if (Object.keys(limpo(inicial)).length) return;
    try {
      const salvo = JSON.parse(window.sessionStorage.getItem(`frivo:portal-${chave}:filtro`) ?? "null") as Partial<T> | null;
      if (salvo) setValores({ ...padrao, ...limpo(salvo) });
    } catch { /* modo privado */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!pronto.current) return;
    const p = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(valores)) {
      if (v && v !== padrao[k]) p.set(k, v); else p.delete(k);
    }
    const qs = p.toString();
    window.history.replaceState(window.history.state, "", qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
    try { window.sessionStorage.setItem(`frivo:portal-${chave}:filtro`, JSON.stringify(valores)); } catch { /* modo privado */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valores]);

  const definir = <K extends keyof T>(k: K, v: T[K]) => setValores((atual) => ({ ...atual, [k]: v }));
  return { valores, definir, limpar: () => setValores(padrao) };
}

function limpo<T extends Record<string, string>>(o: Partial<T>): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === "string" && v !== "")) as Partial<T>;
}
