// @vitest-environment happy-dom
/**
 * A tela aberta o dia inteiro num monitor (24/12): queda de internet, erro passageiro do servidor, virada do dia e sessão.
 * Nenhuma delas pode depender de alguém clicar, nem trocar a lista por uma cópia antiga sem avisar.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { cacheDoServiceWorker } from "@/next.config";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ refresh: vi.fn(), caminho: "/ordens" }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => nav.caminho, useSearchParams: () => new URLSearchParams("") }));

let root: Root;
let rede = true;
let pedidos: { url: string; metodo?: string }[] = [];
const montar = (el: any) => act(async () => { root.render(el); });
const passar = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const faixa = () => document.querySelector("[data-faixa-conexao]")?.textContent ?? null;

beforeEach(async () => {
  vi.useFakeTimers({ now: new Date("2026-12-24T17:05:00Z") });
  rede = true; pedidos = []; nav.refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    pedidos.push({ url, metodo: init?.method });
    if (!rede) throw new TypeError("Failed to fetch");
    return Response.json({ user: { id: "u1" } });
  }));
  document.body.innerHTML = "<div></div>";
  root = createRoot(document.body.firstElementChild!);
});
afterEach(async () => {
  await act(async () => root.unmount());
  (await import("@/lib/ui/conexao")).anotarConexao(true);
  vi.useRealTimers(); vi.unstubAllGlobals();
});

describe("a internet cai com a tela aberta", () => {
  it("a lista não relê sem internet (fica como está), a faixa diz desde quando e a volta relê sozinha, sem recarregar a página", async () => {
    const [{ useAtualizarSozinha }, { FaixaConexao }] = await Promise.all([import("@/components/listagem/cabecalho-lista"), import("@/components/pwa/faixa-conexao")]);
    function Tela() { useAtualizarSozinha(); return createElement(FaixaConexao); }
    await montar(createElement(Tela));
    await passar(60_000);
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    expect(pedidos.every((p) => p.metodo === "HEAD")).toBe(true); // GET passaria pela cópia guardada do navegador
    expect(faixa()).toBeNull();
    rede = false;
    await passar(60_000);
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    expect(faixa()).toMatch(/^Sem conexão desde 14:0\d\. Os dados na tela são dessa hora\.$/);
    const texto = faixa();
    await passar(120_000);
    expect([faixa(), nav.refresh.mock.calls.length]).toEqual([texto, 1]); // a hora é a da queda, não a da última tentativa
    rede = true;
    await passar(16_000);
    expect(faixa()).toBeNull();
    expect(nav.refresh.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("o navegador avisou que caiu: a faixa aparece na hora", async () => {
    const { FaixaConexao } = await import("@/components/pwa/faixa-conexao");
    await montar(createElement(FaixaConexao));
    await act(async () => { window.dispatchEvent(new Event("offline")); });
    expect(faixa()).toContain("Sem conexão desde 14:05");
    await act(async () => { window.dispatchEvent(new Event("online")); await vi.advanceTimersByTimeAsync(10); });
    expect(faixa()).toBeNull();
  });

  it("posições, versão da agenda e sino nunca vêm da cópia guardada; as outras leituras continuam", () => {
    const regra = (caminho: string) => cacheDoServiceWorker.find((r) => (r.urlPattern as any)({ url: new URL(`https://x.test${caminho}`), request: { mode: "cors", destination: "" }, sameOrigin: true }));
    for (const c of ["/api/mapa/posicoes", "/api/calendario/versao?de=1", "/api/alertas", "/api/notificacoes?aba=todas"]) expect(regra(c), c).toBeUndefined();
    for (const c of ["/api/clientes", "/api/alertas/lidos", "/api/mapa/posicoes/x"]) expect(regra(c)?.options?.cacheName, c).toBe("frivo-api");
  });
});

describe("erro passageiro do servidor", () => {
  it("a página de erro tenta sozinha, com espera cada vez maior; sem internet, espera", async () => {
    const { BotaoTentarDeNovo, proximaEspera, ESPERAS_TENTAR_MS } = await import("@/components/erro/acoes-erro");
    const reset = vi.fn();
    await montar(createElement(BotaoTentarDeNovo, { reset }));
    await passar(30_100);
    expect([reset.mock.calls.length, nav.refresh.mock.calls.length]).toEqual([1, 1]);
    rede = false;
    await passar(60_100);
    expect(reset).toHaveBeenCalledTimes(1);
    const agora = Date.now();
    expect([1, 2, 3, 4, 5].map(() => proximaEspera("/outra", agora))).toEqual([...ESPERAS_TENTAR_MS, 300_000]);
    expect(proximaEspera("/outra", agora + 31 * 60_000)).toBe(30_000);
  });
});

describe("sessão", () => {
  it("sem ninguém clicar, a sessão é conferida a cada meia hora; encerrada, a página relê (e o layout leva ao login)", async () => {
    const { SincronizarAcesso } = await import("@/components/acesso/sincronizar-acesso");
    localStorage.setItem("frivo:sessao-renovada", String(Date.now()));
    await montar(createElement(SincronizarAcesso, { mudou: false }));
    const vezes = () => pedidos.filter((p) => p.url === "/api/auth/session").length;
    await passar(20 * 60_000);
    expect(vezes()).toBe(0);
    await passar(11 * 60_000);
    expect(vezes()).toBe(1);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(null)));
    await passar(31 * 60_000);
    expect(nav.refresh).toHaveBeenCalled();
  });
});
