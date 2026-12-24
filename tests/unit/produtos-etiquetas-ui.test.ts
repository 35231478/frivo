// @vitest-environment happy-dom
/**
 * Etiquetas de produto num DOM de verdade: a folha A4 quebra na quantidade certa, os três formatos com prévia, a
 * quantidade por produto e a impressão guardada com nome.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { EtiquetasProdutoClient, type EtiquetaProduto } from "@/app/(dashboard)/configuracoes/produtos/etiquetas/etiquetas-client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: nav.refresh, replace: () => {}, back: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));

const E: EtiquetaProduto[] = ["a", "b"].map((id) => ({ id, nome: `Produto ${id}`, codigo: id.toUpperCase(), preco: 10, unidade: "un", local: null, gtin: "7891234567895", ean13: "7891234567895" }));
let root: Root; let caixa: HTMLDivElement; const posts: any[] = [];
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const quantas = () => document.querySelectorAll("[data-previa-etiquetas] [data-etiqueta-produto]").length;
const folhas = () => document.querySelectorAll("[data-folha-etiquetas]").length;
async function digitar(el: Element | null, valor: string) {
  const e = el as HTMLInputElement;
  const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), "value")!.set!;
  await act(async () => { set.call(e, valor); e.dispatchEvent(new Event(e.tagName === "SELECT" ? "change" : "input", { bubbles: true })); });
}
async function montar(props: object = {}) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(EtiquetasProdutoClient, { etiquetas: E, empresa: "Empresa", voltar: "/estoque/produtos", ...props })); });
}
beforeEach(() => { posts.length = 0; nav.refresh.mockClear(); vi.stubGlobal("fetch", vi.fn(async (_u: string, i: RequestInit) => { posts.push(JSON.parse(String(i.body))); return new Response(JSON.stringify({ id: "i1" }), { status: 201 }); })); });
afterEach(async () => { await act(async () => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

describe("etiquetas de produto", () => {
  it("folha de 21: 22 etiquetas ocupam duas folhas; na de 14, também", async () => {
    await montar();
    expect([quantas(), folhas()]).toEqual([2, 1]);
    await digitar($('[aria-label="Etiquetas de cada produto"]'), "11");
    expect([quantas(), folhas()]).toEqual([22, 2]);
    await digitar($("[data-tamanho]"), "a4-14");
    expect([quantas(), folhas()]).toEqual([22, 2]);
  });
  it("no papel, a folha começa no topo (sem o espaço das opções) e os números ficam fora do desenho das barras", async () => {
    await montar();
    expect($("[data-etiquetas-produto]")!.className).toContain("print:space-y-0");
    const barras = $("[data-previa-etiquetas] [data-ean]")!;
    expect(barras.querySelector("text")).toBeNull();
    expect(barras.nextElementSibling!.textContent).toBe("7891234567895");
    expect(document.querySelector("[data-etiquetas-produto] > style")!.textContent).toContain("size: A4 portrait; margin: 0;");
  });
  it("os três formatos: preço sem código de barras, barras sem preço", async () => {
    await montar();
    const usar = (m: string) => act(async () => { $(`[data-modelo-etiqueta="${m}"]`)!.click(); });
    await usar("PRECO");
    expect([!!$("[data-previa-etiquetas] [data-preco-etiqueta]"), !!$("[data-previa-etiquetas] [data-ean]")]).toEqual([true, false]);
    await usar("BARRAS");
    expect([!!$("[data-previa-etiquetas] [data-preco-etiqueta]"), !!$("[data-previa-etiquetas] [data-ean]")]).toEqual([false, true]);
  });
  it("quantidade por produto e impressão guardada com nome", async () => {
    await montar();
    await digitar($("[data-modo-quantidade]"), "produto");
    await digitar($('[data-quantidade-etiqueta="a"]'), "3");
    await digitar($('[data-quantidade-etiqueta="b"]'), "0");
    expect(quantas()).toBe(3);
    await act(async () => { $("[data-guardar-impressao]")!.click(); });
    expect(posts).toHaveLength(0); // sem nome, não grava
    await digitar($("[data-nome-impressao]"), "Prateleira A");
    await act(async () => { $("[data-guardar-impressao]")!.click(); });
    expect(posts[0]).toMatchObject({ nome: "Prateleira A", config: { ids: ["a", "b"], tamanho: "a4-21", porProduto: true, quantidades: { a: 3, b: 0 } } });
    expect(nav.refresh).toHaveBeenCalled();
  });
  it("a impressão guardada abre como foi guardada e só mostra excluir para quem pode", async () => {
    await montar({
      inicial: { ids: ["a", "b"], tamanho: "a4-14", dados: { nome: true }, porProduto: true, copias: 1, quantidades: { a: 2, b: 1 } }, nomeInicial: "Balcão",
      guardadas: [{ id: "g1", nome: "Balcão", quando: "23/12/2026", autor: "Ana", produtos: 2, apaga: true }, { id: "g2", nome: "Vitrine", quando: "22/12/2026", autor: "Rui", produtos: 1, apaga: false }],
    });
    expect(quantas()).toBe(3);
    expect(($("[data-nome-impressao]") as HTMLInputElement).value).toBe("Balcão");
    expect([!!$('[aria-label="Excluir a impressão Balcão"]'), !!$('[aria-label="Excluir a impressão Vitrine"]')]).toEqual([true, false]);
  });
});
