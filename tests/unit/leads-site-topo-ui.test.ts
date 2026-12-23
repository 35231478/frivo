// @vitest-environment happy-dom
/**
 * Leads do site no cabeçalho padrão das listas: título com o ⓘ e total; Status no painel de Filtros, com etiqueta; o
 * contador "novos em 24h" na faixa filtra por eles (e de novo tira).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: () => {}, replace: nav.replace, back: () => {} }),
  usePathname: () => "/leads-site", useSearchParams: () => new URLSearchParams(nav.qs),
}));

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
const desmontar = () => { act(() => root?.unmount()); caixa?.parentNode?.removeChild(caixa); root = null; caixa = null; };
beforeEach(() => { nav.replace.mockClear(); nav.qs = ""; localStorage.clear(); });
afterEach(() => { desmontar(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const ultimaUrl = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? "");

const STATUS = [{ value: "novos", label: "Novos em 24h" }, { value: "descartados", label: "Descartados" }];

async function montar(el: (m: typeof import("@/components/orcamento/topo-lista-leads")) => ReturnType<typeof createElement>) {
  const { ListaUrl } = await import("@/components/listagem/lista-url");
  const m = await import("@/components/orcamento/topo-lista-leads");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(ListaUrl, { chave: "leads-site", paramBusca: "q", qAtual: "", lembrarFiltros: false, children: el(m) } as any));
  });
  await esperar();
}

describe("Leads do site: o alto da lista", () => {
  it("título, total e a Situação à vista (um filtro só: sem botão nem etiqueta)", async () => {
    nav.qs = "status=descartados";
    await montar((m) => createElement(m.TopoListaLeads, { total: 4, status: STATUS }));
    const topo = $("[data-cabecalho-lista]")!;
    expect(txt(topo.querySelector("h1"))).toBe("Leads do site");
    expect(txt(topo.querySelector("[data-total-lista]"))).toBe("4");
    expect($$("[data-etiqueta-filtro]").map(txt)).toEqual(["Situação: Descartados"]);
    await clicar($("[data-tirar-etiqueta='status']"));
    expect(ultimaUrl()).not.toContain("status");
    await clicar($("[data-abrir-filtros]"));
    expect($("[data-cartao-filtro='status'] select")).toBeTruthy();
  });

  it("o contador dos novos em 24h filtra por eles; ativo, tocar de novo tira", async () => {
    await montar((m) => createElement(m.ContadorLeadsNovos, { novos: 2 }));
    expect(txt($("[data-contador='novos']"))).toMatch(/^2\s*novos em 24h$/);
    await clicar($("[data-contador='novos']"));
    expect(ultimaUrl()).toContain("status=novos");
    desmontar();
    nav.qs = "status=novos";
    await montar((m) => createElement(m.ContadorLeadsNovos, { novos: 1 }));
    expect(txt($("[data-contador='novos']"))).toMatch(/^1\s*novo em 24h$/);
    expect($("[data-contador='novos']")!.getAttribute("aria-pressed")).toBe("true");
    await clicar($("[data-contador='novos']"));
    expect(ultimaUrl()).not.toContain("status");
  });
});
