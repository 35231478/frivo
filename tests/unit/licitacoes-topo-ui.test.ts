// @vitest-environment happy-dom
/**
 * Licitações no cabeçalho padrão das listas: título, total e busca numa linha; o primário acompanha a aba (Nova
 * licitação no quadro, Nova data na aba Datas); as abas ficam logo abaixo.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/licitacoes", useSearchParams: () => new URLSearchParams(),
}));

const LIC = (id: string, numero: string, orgao: string) => ({
  id, numero, orgao, objeto: "Manutenção de ar-condicionado", etapa: "TRIAGEM", responsavelId: null, responsavelNome: null, portal: null,
  proxima: null, valorEstimado: null, valorProposta: null, datas: [],
});
const LICITACOES = { licitacoes: [LIC("l1", "PE 10/2026", "Prefeitura de Anápolis"), LIC("l2", "PE 22/2026", "Câmara de Goiânia")], pessoas: [] };
const DATAS = { itens: [], pessoas: [], cartoes: [{ id: "l1", numero: "PE 10/2026", orgao: "Prefeitura de Anápolis" }] };

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(String(url).startsWith("/api/licitacoes/datas") ? DATAS : LICITACOES), { status: 200, headers: { "Content-Type": "application/json" } })));
});
afterEach(() => { act(() => root?.unmount()); caixa?.parentNode?.removeChild(caixa); root = null; caixa = null; vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

async function montar(props: Record<string, boolean> = {}) {
  const { LicitacoesTela } = await import("@/components/licitacoes/licitacoes-tela");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(LicitacoesTela, { podeCriar: true, podeEditar: true, podeExcluir: true, ...props })); });
  await esperar();
}

describe("Licitações: o alto da lista", () => {
  it("título, total e busca numa linha; a busca filtra e o total acompanha", async () => {
    await montar();
    const topo = $("[data-cabecalho-lista]")!;
    expect(txt(topo.querySelector("h1"))).toBe("Licitações");
    expect(txt(topo.querySelector("[data-total-lista]"))).toBe("2");
    expect(txt(topo.querySelector("[data-nova-licitacao]"))).toContain("Nova licitação");
    const busca = topo.querySelector("[data-busca-lista] input") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(busca, "anápolis");
      busca.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await esperar();
    expect(txt(topo.querySelector("[data-total-lista]"))).toBe("1");
  });

  it("na aba Datas: sem busca e o primário vira Nova data, que abre o formulário", async () => {
    await montar();
    await clicar($("[data-aba='datas']"));
    const topo = $("[data-cabecalho-lista]")!;
    expect(topo.querySelector("[data-busca-lista]")).toBeNull();
    expect(topo.querySelector("[data-nova-licitacao]")).toBeNull();
    expect(txt(topo.querySelector("[data-total-lista]"))).toBe("0");
    await clicar(topo.querySelector("[data-nova-data-aba]"));
    expect($("[role='dialog']")).toBeTruthy();
  });

  it("CO-04: na aba Datas, a mensagem de erro da API aparece (antes virava a mensagem genérica)", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => String(url).startsWith("/api/licitacoes/datas?todas=1")
      ? new Response(JSON.stringify({ erro: "Sem permissão para ver as datas." }), { status: 403, headers: { "Content-Type": "application/json" } })
      : new Response(JSON.stringify(String(url).startsWith("/api/licitacoes/datas") ? DATAS : LICITACOES), { status: 200, headers: { "Content-Type": "application/json" } })));
    await montar();
    await clicar($("[data-aba='datas']"));
    expect(txt($("[data-erro-lista]"))).toContain("Sem permissão para ver as datas.");
  });

  it("sem criar: sem Nova licitação", async () => {
    await montar({ podeCriar: false });
    expect($("[data-nova-licitacao]")).toBeNull();
  });
});
