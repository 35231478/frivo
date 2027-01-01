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
/** O cache das outras páginas (a regra "Navegações" do next.config); sai com a sessão, como o do app */
export const CACHE_PAGINAS = "frivo-paginas";
/** Depois que o app abre, o tempo até guardar a tela ao lado: o Meu dia e as OS do dia baixam antes */
const ESPERA_GUARDAR_TELA_MS = 4000;

type Armazem = CacheStorage | undefined;
const armazemDaqui = (): Armazem => (typeof caches === "undefined" ? undefined : caches);
/** A página como o service worker a guardaria. Sessão vencida, sem acesso (o servidor manda para outra), erro ou sem sinal: nada */
async function baixarPagina(endereco: string, buscar: typeof fetch): Promise<Response | null> {
  try {
    const res = await buscar(endereco, { credentials: "same-origin", cache: "no-store" });
    return res.ok && !res.redirected && (res.headers.get("content-type") ?? "").includes("text/html") ? res : null;
  } catch { return null; }
}

/** Guarda uma página que ainda não foi aberta, para abrir sem sinal. Sem conseguir baixar, a guardada antes fica */
export async function guardarPagina(endereco: string, armazem: Armazem = armazemDaqui(), buscar: typeof fetch = (...a) => fetch(...a)): Promise<boolean> {
  if (!armazem) return false;
  const res = await baixarPagina(endereco, buscar);
  if (!res) return false;
  try { await (await armazem.open(CACHE_PAGINAS)).put(endereco, res); return true; } catch { return false; }
}

/**
 * Baixa a página do app e troca a guardada. Sessão vencida (vem a tela de entrada), erro ou sem sinal: deixa a guardada
 * como está (nunca troca uma página que abre por uma que não abre).
 */
export async function renovarPaginaGuardada(armazem: Armazem = armazemDaqui(), buscar: typeof fetch = (...a) => fetch(...a)): Promise<boolean> {
  if (!armazem) return false;
  const res = await baixarPagina("/tecnico", buscar);
  if (!res) return false;
  try {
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

/**
 * Uma tela do app que é página própria (o Serviço já feito) fica no aparelho antes de alguém abrir: o técnico a usa no
 * subsolo e na casa de máquinas. Guarda uma vez por abertura do app (se faltar sinal, quando ele volta) e de novo quando
 * a versão nova assume.
 */
export function useGuardarTela(endereco: string, ligada: boolean) {
  useEffect(() => {
    if (!ligada) return;
    let guardada = false;
    const guardarAgora = () => { if (navigator.onLine !== false) void guardarPagina(endereco).then((ok) => { guardada ||= ok; }); };
    const aoVoltar = () => { if (!guardada) guardarAgora(); };
    const id = setTimeout(guardarAgora, ESPERA_GUARDAR_TELA_MS), sw = navigator.serviceWorker;
    window.addEventListener("online", aoVoltar);
    sw?.addEventListener?.("controllerchange", guardarAgora);
    return () => { clearTimeout(id); window.removeEventListener("online", aoVoltar); sw?.removeEventListener?.("controllerchange", guardarAgora); };
  }, [endereco, ligada]);
}
