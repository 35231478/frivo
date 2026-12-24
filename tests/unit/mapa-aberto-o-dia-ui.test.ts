// @vitest-environment happy-dom
/** O mapa aberto o dia inteiro: uma consulta leve por minuto, recarga só quando o dia muda, nada com a aba escondida, espera maior sem conexão */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: vi.fn(), replace: vi.fn() }), usePathname: () => "/mapa", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));

const INICIO = new Date("2026-12-24T13:00:00Z");
let root: Root, caixa: HTMLElement, versao = "v1", ok = true, visivel = "visible";
const busca = vi.fn(async (_url: string) => { if (!ok) throw new Error("sem conexão"); return new Response(JSON.stringify({ rastreio: true, tecnicos: [], geradoEm: new Date().toISOString(), versao })); });
const passa = (min: number) => act(async () => { await vi.advanceTimersByTimeAsync(min * 60_000); });

beforeEach(async () => {
  vi.useFakeTimers(); vi.setSystemTime(INICIO); vi.stubGlobal("fetch", (url: string) => (String(url).startsWith("/api/mapa/") ? busca(url) : Promise.resolve(new Response("{}")))); busca.mockClear(); refresh.mockClear(); versao = "v1"; ok = true; visivel = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visivel });
  const { MapaClient } = await import("@/components/mapa/mapa-client");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(MapaClient, { inicial: { rastreio: true, tecnicos: [], geradoEm: INICIO.toISOString() }, podeConfigurar: true, dia: "2026-12-24", hoje: "2026-12-24" } as any)); });
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it("por minuto, uma consulta; a página só recarrega na primeira, na mudança e a cada 5 min", async () => {
  await passa(4);
  expect([busca.mock.calls.length, refresh.mock.calls.length]).toEqual([4, 1]);
  expect(busca.mock.calls[0][0]).toBe("/api/mapa/posicoes?dia=2026-12-24");
  versao = "v2"; await passa(1);
  expect(refresh).toHaveBeenCalledTimes(2);
  await passa(5);
  expect([busca.mock.calls.length, refresh.mock.calls.length]).toEqual([10, 3]);
});

it("aba escondida não consulta; ao voltar, busca uma vez", async () => {
  visivel = "hidden"; await passa(60);
  expect(busca).not.toHaveBeenCalled();
  visivel = "visible"; await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  expect(busca).toHaveBeenCalledTimes(1);
});

it("sem conexão: não recarrega a página, avisa, e as tentativas espaçam até 5 min", async () => {
  ok = false; await passa(30);
  expect(refresh).not.toHaveBeenCalled();
  expect(busca.mock.calls.length).toBeLessThanOrEqual(9);
  expect(caixa.textContent).toContain("Sem conexão");
  ok = true; await passa(5);
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(caixa.textContent).not.toContain("Sem conexão");
});

it("o marcador só é refeito quando muda: todo ícone sai da mesma função que guarda os iguais", () => {
  expect(readFileSync("components/mapa/mapa-leaflet.tsx", "utf8").match(/L\.divIcon\(/g)).toHaveLength(1);
});
