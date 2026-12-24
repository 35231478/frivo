// @vitest-environment happy-dom
/**
 * Diferenças do Conta Azul 436 e 437: Notas recebidas continua no Financeiro (sem o Estoque) e faz parte de Notas de compra, e o alto dela
 * importa a nota pelo arquivo XML (a mesma gaveta de Notas de compra) ou pela chave, cada um com a permissão dele.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: () => {}, refresh: () => {}, push: () => {}, back: () => {} }),
  usePathname: () => "/financeiro/notas-recebidas", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));

let root: Root;
let caixa: HTMLDivElement;
beforeEach(() => { vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ valor: null }), { status: 200 }))); });
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const clicar = async (el: HTMLElement | null) => { expect(el).toBeTruthy(); await act(async () => { el!.click(); await new Promise((r) => setTimeout(r, 0)); }); };
const txt = (el: Element | null) => (el?.textContent ?? "").trim();

async function topo(p: { podeXml: boolean; podeChave: boolean; podeReprocessar: boolean }) {
  const { TopoRecebidas } = await import("@/components/fiscal/notas-recebidas");
  const { ListaUrl } = await import("@/components/listagem/lista-url");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(ListaUrl, { chave: "t", paramBusca: "q", qAtual: "" } as any, createElement(TopoRecebidas, { total: 3, podeAtualizar: true, ...p }))); });
}

describe("Notas recebidas: importar pelo XML ou pela chave", () => {
  it("os dois jeitos no mesmo botão; o XML abre a gaveta e a chave, a janela", async () => {
    await topo({ podeXml: true, podeChave: true, podeReprocessar: true });
    await clicar($("[data-importar-nota]"));
    expect([...document.querySelectorAll("[data-menu-acoes] [data-item]")].map(txt)).toEqual(["Pelo arquivo XML", "Pela chave"]);
    await clicar($('[data-item="importar-xml"]'));
    expect($("[data-upload-xml]")).toBeTruthy();
    await clicar($("[data-importar-nota]"));
    await clicar($('[data-item="importar-chave"]'));
    expect($("[data-reprocessar]")).toBeTruthy();
  });

  it("sem a busca das NF-e, a chave fica apagada com o porquê; sem permissão, o botão some", async () => {
    await topo({ podeXml: false, podeChave: true, podeReprocessar: false });
    await clicar($("[data-importar-nota]"));
    expect($('[data-item="importar-xml"]')).toBeNull();
    expect($('[data-item="importar-chave"]')?.getAttribute("title")).toMatch(/Ligue a busca/);
    act(() => root.unmount());
    await topo({ podeXml: false, podeChave: false, podeReprocessar: false });
    expect($("[data-importar-nota]")).toBeNull();
  });
});

describe("no menu", () => {
  it("Notas de compras: o mesmo nome e a mesma lista nos dois menus; as recebidas são aba dela", async () => {
    const { VISTAS } = await import("@/components/layout/sidebar");
    const itens = (v: "operacional" | "financeiro") => VISTAS[v].flatMap((s) => s.entries).flatMap((e) => ("tipo" in e ? e.itens : [e]));
    const item = (v: "operacional" | "financeiro") => itens(v).filter((i) => /^Notas (de compra|recebidas)/.test(i.label)).map((i) => [i.label, i.href, i.abas?.at(-1)?.href]);
    expect(item("financeiro")).toEqual([["Notas de compras", "/estoque/notas", "/financeiro/notas-recebidas"]]);
    expect(item("operacional")).toEqual(item("financeiro"));
  });
});
