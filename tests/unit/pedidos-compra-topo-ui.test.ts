// @vitest-environment happy-dom
/**
 * Pedidos de compra no cabeçalho padrão das listas: título, total, busca, Filtros (Situação, Origem, Comprador, Só
 * abertos, Cancelados) com etiquetas, e o primário Novo pedido avulso só para quem gerencia Compras.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: () => {}, replace: nav.replace, back: () => {} }),
  usePathname: () => "/compras/pedidos", useSearchParams: () => new URLSearchParams(nav.qs),
}));

let root: Root;
let caixa: HTMLDivElement;
beforeEach(() => {
  nav.replace.mockClear(); nav.qs = ""; localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ valor: null }), { status: 200, headers: { "Content-Type": "application/json" } })));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const ultimaUrl = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? "");

async function montar(props: Record<string, unknown> = {}) {
  const { ListaUrl } = await import("@/components/listagem/lista-url");
  const { TopoListaPedidos } = await import("@/components/compras/topo-lista-pedidos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(ListaUrl, { chave: "pedidos-compra", paramBusca: "q", qAtual: "", lembrarFiltros: false,
      children: createElement(TopoListaPedidos, { total: 7, podeCriar: true, compradores: [{ id: "u1", nome: "Rui" }], ...props } as any) }));
  });
  await esperar();
}

describe("Pedidos de compra: o alto da lista", () => {
  it("uma linha: título, total, busca, Filtros e Novo pedido avulso", async () => {
    await montar();
    const topo = $("[data-cabecalho-lista]")!;
    expect(txt(topo.querySelector("h1"))).toBe("Pedidos de compra");
    expect(txt(topo.querySelector("[data-total-lista]"))).toBe("7");
    expect(topo.querySelector("[data-busca-lista] input")).toBeTruthy();
    expect(topo.querySelector("[data-abrir-filtros]")).toBeTruthy();
    expect(topo.querySelector("[data-novo-avulso]")?.getAttribute("href")).toBe("/compras/pedidos/novo");
  });

  it("sem Compras › gerenciar: sem Novo pedido avulso", async () => {
    await montar({ podeCriar: false });
    expect($("[data-novo-avulso]")).toBeNull();
  });

  it("os filtros da URL viram etiquetas; o X tira só aquele; o painel tem os cinco", async () => {
    nav.qs = "status=COTANDO&origem=AVULSO&compradorId=u1&abertos=1&cancelados=1";
    await montar();
    expect($$("[data-etiqueta-filtro]").map(txt)).toEqual(["Situação: Em cotação", "Origem: Avulso", "Comprador: Rui", "Só abertos", "Com os cancelados"]);
    await clicar($("[data-tirar-etiqueta='origem']"));
    expect(ultimaUrl()).not.toContain("origem");
    expect(ultimaUrl()).toContain("status=COTANDO");
    await clicar($("[data-abrir-filtros]"));
    for (const id of ["status", "origem", "compradorId", "abertos", "cancelados"]) expect($(`[data-cartao-filtro='${id}']`), id).toBeTruthy();
  });

  it("sem comprador em pedido nenhum: o filtro Comprador não aparece", async () => {
    await montar({ compradores: [] });
    await clicar($("[data-abrir-filtros]"));
    expect($("[data-cartao-filtro='compradorId']")).toBeNull();
    expect($("[data-cartao-filtro='status']")).toBeTruthy();
  });
});
