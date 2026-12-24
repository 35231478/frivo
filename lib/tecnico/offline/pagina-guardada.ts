"use client";
/**
 * Versão nova do app chegando com o técnico no meio do dia (3ª rodada de QA, celular ruim). O service worker novo assume
 * na hora e troca o pacote guardado (os pedaços da versão antiga saem). A página do app guardada para abrir sem sinal
 * (cache "frivo-tecnico", next.config) continuava a da versão ANTIGA, que pede pedaços que já não estão no pacote: sem
 * sinal, o app só abria enquanto o cache comum do navegador ainda tivesse esses pedaços — no celular de memória cheia, o
 * navegador apaga esse cache primeiro, e o app não abria mais. Aqui, quando a versão nova assume (com sinal), a página
 * guardada passa a ser a da versão nova.
 */
import { useEffect } from "react";
import { marcarPaginaNova } from "@/lib/tecnico/versao-nova";

/** O cache da página do app (o mesmo nome da regra do service worker no next.config) */
export const CACHE_PAGINA_APP = "frivo-tecnico";

/**
 * Baixa a página do app e troca a guardada. Sessão vencida (vem a tela de entrada), erro ou sem sinal: deixa a guardada
 * como está (nunca troca uma página que abre por uma que não abre).
 */
export async function renovarPaginaGuardada(
  armazem: CacheStorage | undefined = typeof caches === "undefined" ? undefined : caches,
  buscar: typeof fetch = (...a) => fetch(...a),
): Promise<boolean> {
  if (!armazem) return false;
  try {
    const res = await buscar("/tecnico", { credentials: "same-origin", cache: "no-store" });
    if (!res.ok || res.redirected || !(res.headers.get("content-type") ?? "").includes("text/html")) return false;
    const cache = await armazem.open(CACHE_PAGINA_APP);
    // As cópias antigas saem todas (com `?ver=…` também: o service worker abre qualquer uma ignorando o resto do endereço)
    for (const k of await cache.keys()) await cache.delete(k);
    await cache.put("/tecnico", res);
    return true;
  } catch { return false; }
}

/** Liga a troca: a cada versão nova que assume o app aberto */
export function useRenovarPaginaAoAtualizar(sw: ServiceWorkerContainer | undefined = typeof navigator === "undefined" ? undefined : navigator.serviceWorker) {
  useEffect(() => {
    if (!sw?.addEventListener) return;
    const aoTrocar = () => { void renovarPaginaGuardada().then((ok) => { if (ok) marcarPaginaNova(); }); };
    sw.addEventListener("controllerchange", aoTrocar);
    return () => sw.removeEventListener("controllerchange", aoTrocar);
  }, [sw]);
}
