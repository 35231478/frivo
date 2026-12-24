// @vitest-environment happy-dom
/**
 * O alto da lista de Obras no cabeçalho padrão das listas (components/projetos/projetos-barra):
 *  - uma linha: título, total, busca, Filtros e Nova obra (a gaveta de cadastro);
 *  - os filtros aplicados viram etiquetas com X; Atrasadas e Com alerta também, quando ligados;
 *  - Atrasadas e Com alerta são contadores da faixa da tabela: só com contagem (ou ligados).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), busca: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/projetos", useSearchParams: () => new URLSearchParams(nav.busca),
}));

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
beforeEach(() => {
  nav.replace.mockClear(); nav.busca = ""; localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } })));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; caixa = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null | undefined) => { expect(el, "elemento a clicar").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const ultimaUrl = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? "");

async function abrir(busca: string, { podeCriar = true, atrasadas = 2, comAlerta = 0 } = {}) {
  nav.busca = busca;
  const [{ TopoListaObras, ContadoresObras }, { ListaUrl }, { PermissoesProvider }] = await Promise.all([
    import("@/components/projetos/projetos-barra"), import("@/components/listagem/lista-url"), import("@/components/providers/permissoes-provider"),
  ]);
  const tela: ReactElement = createElement(ListaUrl, { chave: "projetos", paramBusca: "busca", qAtual: "", lembrarFiltros: false, children: [
    createElement(TopoListaObras, { key: "topo", total: 5, podeCriar, usuarios: [{ id: "u1", nome: "Marina", ativo: true }], situacoes: [{ value: "PLANEJADA", label: "Planejada" }] }),
    createElement("div", { key: "faixa", "data-faixa": true }, createElement(ContadoresObras, { atrasadas, comAlerta })),
  ] });
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: montarPermissoes({ projetos: ["visualizar", "criar"] }), children: tela })); });
  await esperar();
}

describe("o alto da lista de Obras", () => {
  it("uma linha: título, total, busca, Filtros e Nova obra (abre a gaveta); sem filtro, sem linha de etiquetas", async () => {
    await abrir("");
    const topo = $("[data-cabecalho-lista]")!;
    expect(txt(topo.querySelector("h1"))).toBe("Obras");
    expect(txt(topo.querySelector("[data-total-lista]"))).toBe("5");
    expect(topo.querySelector('[data-busca-lista] input[aria-label="Pesquisar obras"]')).not.toBeNull();
    expect(topo.querySelector("[data-abrir-filtros]")).not.toBeNull();
    expect($("[data-filtros-aplicados]")).toBeNull();
    await clicar(topo.querySelector("[data-novo-projeto]"));
    expect(txt($('[role="dialog"]'))).toContain("Nova obra");
  });

  it("sem permissão de criar, sem Nova obra", async () => {
    await abrir("", { podeCriar: false });
    expect($("[data-novo-projeto]")).toBeNull();
  });

  it("contadores só com contagem; o clique liga o atalho, que vira etiqueta com X", async () => {
    await abrir("");
    expect($$("[data-faixa] [data-contador]").map((b) => b.getAttribute("data-contador"))).toEqual(["atrasadas"]);
    await clicar($('[data-contador="atrasadas"]'));
    expect(ultimaUrl()).toBe("/projetos?atrasadas=1");
    act(() => root?.unmount()); caixa?.remove();
    await abrir("atrasadas=1&situacao=PLANEJADA&inativos=1&alerta=1");
    expect($$("[data-faixa] [data-contador]").map((b) => b.getAttribute("data-contador"))).toEqual(["atrasadas", "alerta"]); // Com alerta ligado fica, para poder desligar
    expect($$("[data-etiqueta-filtro]").map(txt)).toEqual(["Situação: Planejada", "Com as inativas", "Atrasadas", "Com alerta"]);
    await clicar($('[data-tirar-etiqueta="situacao"]'));
    expect(ultimaUrl()).toBe("/projetos?atrasadas=1&inativos=1&alerta=1");
  });
});
