// @vitest-environment happy-dom
/**
 * Etapas com prazo no cabeçalho padrão das listas: título com o ⓘ e total; Status e Modelo de etapas no painel de
 * Filtros, com etiquetas (o X tira só aquele).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: () => {}, replace: nav.replace, back: () => {} }),
  usePathname: () => "/ordens/etapas", useSearchParams: () => new URLSearchParams(nav.qs),
}));

let root: Root;
let caixa: HTMLDivElement;
beforeEach(() => { nav.replace.mockClear(); nav.qs = ""; localStorage.clear(); });
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const ultimaUrl = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? "");

const STATUS = [{ value: "ATRASADO", label: "Atrasado" }, { value: "VENCE_HOJE", label: "Vence hoje" }];
const MODELOS = [{ value: "t1", label: "Compra de peça" }];

async function montar() {
  const { ListaUrl, FiltroSelectUrl } = await import("@/components/listagem/lista-url");
  const { TopoListaPrazos } = await import("@/components/os/topo-lista-prazos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(ListaUrl, { chave: "prazos", paramBusca: "q", qAtual: "", lembrarFiltros: false,
      children: createElement(TopoListaPrazos, {
        total: 7, status: STATUS, modelos: MODELOS,
        campoStatus: createElement(FiltroSelectUrl, { param: "status", vazio: "Todos os status", rotulo: "Status", opcoes: STATUS }),
        campoModelo: createElement(FiltroSelectUrl, { param: "templateId", vazio: "Todos os modelos", rotulo: "Modelo", opcoes: MODELOS }),
      }) } as any));
  });
  await esperar();
}

describe("Etapas com prazo: o alto da lista", () => {
  it("título, total e Filtros numa linha; os selects soltos saíram da página", async () => {
    await montar();
    const topo = $("[data-cabecalho-lista]")!;
    expect(txt(topo.querySelector("h1"))).toBe("Etapas com prazo");
    expect(txt(topo.querySelector("[data-total-lista]"))).toBe("7");
    expect(topo.querySelector("[data-abrir-filtros]")).toBeTruthy();
    const pagina = readFileSync(path.resolve(__dirname, "../../app/(dashboard)/ordens/etapas/page.tsx"), "utf8");
    expect(pagina).toMatch(/<TopoListaPrazos/);
    expect(pagina).not.toMatch(/bg-surface-alt\/40">\s*<FiltroSelectUrl/);
  });

  it("Status e Modelo viram etiquetas; o X tira só aquele; os dois cartões no painel", async () => {
    nav.qs = "status=VENCE_HOJE&templateId=t1";
    await montar();
    expect($$("[data-etiqueta-filtro]").map(txt)).toEqual(["Status: Vence hoje", "Modelo: Compra de peça"]);
    await clicar($("[data-tirar-etiqueta='modelo']"));
    expect(ultimaUrl()).not.toContain("templateId");
    expect(ultimaUrl()).toContain("status=VENCE_HOJE");
    await clicar($("[data-abrir-filtros]"));
    for (const id of ["status", "modelo"]) expect($(`[data-cartao-filtro='${id}'] select`), id).toBeTruthy();
  });
});
