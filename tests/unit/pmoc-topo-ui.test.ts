// @vitest-environment happy-dom
/**
 * PMOC no cabeçalho padrão das listas: título, total, busca, Filtros (Status, Só com OS atrasadas, Inativos) com
 * etiquetas, Configurações do PMOC no Mais opções (quem edita) e o primário Novo PMOC (quem cria).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: () => {}, replace: nav.replace, back: () => {} }),
  usePathname: () => "/pmoc", useSearchParams: () => new URLSearchParams(nav.qs),
}));

let root: Root;
let caixa: HTMLDivElement;
beforeEach(() => {
  nav.replace.mockClear(); nav.qs = ""; localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ diasAviso: 30, diasAvisoLaudo: 30, textoPadrao: "", textoDoSistema: "" }), { status: 200, headers: { "Content-Type": "application/json" } })));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const ultimaUrl = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? "");

const STATUS = [{ value: "VIGENTE", label: "Vigente" }, { value: "EXPIRADO", label: "Expirado" }, { value: "VENCENDO", label: "Vencendo em até 30 dias" }];

async function montar(props: Record<string, unknown> = {}) {
  const { ListaUrl } = await import("@/components/listagem/lista-url");
  const { TopoListaPmoc } = await import("@/components/pmoc/topo-lista-pmoc");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(ListaUrl, { chave: "pmoc", paramBusca: "busca", qAtual: "", lembrarFiltros: false,
      children: createElement(TopoListaPmoc, { total: 4, podeCriar: true, podeEditar: true, status: STATUS, ...props } as any) }));
  });
  await esperar();
}

describe("PMOC: o alto da lista", () => {
  it("uma linha: título, total, busca, Filtros, Mais opções e Novo PMOC", async () => {
    await montar();
    const topo = $("[data-cabecalho-lista]")!;
    expect(txt(topo.querySelector("h1"))).toBe("PMOC");
    expect(txt(topo.querySelector("[data-total-lista]"))).toBe("4");
    expect(topo.querySelector("[data-busca-lista] input")).toBeTruthy();
    expect(topo.querySelector("[data-abrir-filtros]")).toBeTruthy();
    expect(topo.querySelector("[data-novo-pmoc]")?.getAttribute("href")).toBe("/pmoc/novo");
  });

  it("Configurações do PMOC fica no Mais opções e abre o mesmo formulário", async () => {
    await montar();
    expect($("[data-form-config-pmoc]")).toBeNull();
    await clicar($("[data-mais-acoes]"));
    await clicar($("[data-config-pmoc]"));
    expect($("[data-form-config-pmoc]")).toBeTruthy();
    expect(vi.mocked(fetch).mock.calls.map((c) => String(c[0]))).toContain("/api/pmocs/configuracao");
  });

  it("sem editar: Mais opções só com as Aprovações do RT (no celular); sem criar: sem Novo PMOC", async () => {
    await montar({ podeEditar: false, podeCriar: false });
    await clicar($("[data-mais-acoes]"));
    expect($("[data-config-pmoc]")).toBeNull();
    expect($$("[data-mesa-rt-link]").every((a) => a.getAttribute("href") === "/pmoc/aprovar")).toBe(true);
    expect($$("[data-mesa-rt-link]").length).toBeGreaterThan(0);
    expect($("[data-novo-pmoc]")).toBeNull();
  });

  it("Situação, OS atrasadas e Inativos viram etiquetas; o X tira só aquele", async () => {
    nav.qs = "status=VENCENDO&atrasadas=1&inativos=1";
    await montar();
    expect($$("[data-etiqueta-filtro]").map(txt)).toEqual(["Situação: Vencendo em até 30 dias", "Só com OS atrasadas", "Com os inativos"]);
    await clicar($("[data-tirar-etiqueta='atrasadas']"));
    expect(ultimaUrl()).not.toContain("atrasadas");
    expect(ultimaUrl()).toContain("status=VENCENDO");
    await clicar($("[data-abrir-filtros]"));
    for (const id of ["status", "atrasadas", "inativos"]) expect($(`[data-cartao-filtro='${id}']`), id).toBeTruthy();
  });
});
