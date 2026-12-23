// @vitest-environment happy-dom
/**
 * Diferenças do Conta Azul 436 e 437: Notas recebidas é aba de Notas de compra (no menu e na tela), e o alto dela
 * importa a nota pelo arquivo XML (a mesma gaveta de Notas de compra) ou pela chave, cada um com a permissão dele.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";
import { abasNotasDeCompra } from "@/lib/navegacao/abas-notas-compra";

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

describe("abas de Notas de compra", () => {
  it("cada aba segue a permissão e o módulo da tela dela", () => {
    const hrefs = (p: any, tem: any, role?: string) => abasNotasDeCompra({ permissoes: p, role }, tem).map((a) => a.href);
    expect(hrefs(permissoesTotais(), { estoque: true, fiscal: true }, "ADMIN")).toEqual(["/estoque/notas", "/financeiro/notas-recebidas"]);
    expect(hrefs(permissoesTotais(), { estoque: true, fiscal: false }, "ADMIN")).toEqual(["/estoque/notas"]);
    expect(hrefs(montarPermissoes({ estoque: ["visualizar"] }), { estoque: true, fiscal: true })).toEqual(["/estoque/notas"]);
    expect(hrefs(montarPermissoes({ financeiro: ["visualizar"] }), { estoque: true, fiscal: true })).toEqual(["/financeiro/notas-recebidas"]);
  });

  it("no menu, Notas de compra leva as duas, no Estoque e no Financeiro (a tela não troca o menu da pessoa)", async () => {
    const { VISTAS } = await import("@/components/layout/sidebar");
    for (const vista of ["operacional", "financeiro"] as const) {
      const itens = VISTAS[vista].flatMap((s) => s.entries).flatMap((e) => ("tipo" in e ? e.itens : [e]));
      expect(itens.find((i) => i.href === "/estoque/notas")?.abas?.map((a) => a.href), vista).toEqual(["/financeiro/notas-recebidas"]);
      expect(itens.some((i) => i.href === "/financeiro/notas-recebidas"), vista).toBe(false);
    }
  });
});
