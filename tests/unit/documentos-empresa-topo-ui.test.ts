// @vitest-environment happy-dom
/**
 * Documentos da empresa no cabeçalho padrão das listas: título, total e busca numa linha; Mostrar anteriores no painel
 * de Filtros (na URL, com etiqueta); Avisos e sites de emissão no Mais ações (quem edita) e o primário Novo documento (quem cria).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: () => {}, replace: nav.replace, back: () => {} }),
  usePathname: () => "/documentos-empresa", useSearchParams: () => new URLSearchParams(nav.qs),
}));

const DOC = (id: string, nome: string, o: Record<string, unknown> = {}) => ({
  id, tipo: "OUTRO", grupo: "OUTROS", nome, numero: null, emitidoEm: null, validoAte: null, responsavelId: null, responsavelNome: null,
  observacao: null, arquivo: null, situacao: "SEM_VALIDADE", dias: null, site: null, ...o,
});
const DADOS = { documentos: [DOC("d1", "Alvará da sede"), DOC("d2", "Balanço 2025")], config: { avisoDias: 30, sites: {} }, pessoas: [] };

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
beforeEach(() => {
  nav.replace.mockClear(); nav.qs = ""; localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(DADOS), { status: 200, headers: { "Content-Type": "application/json" } })));
});
afterEach(() => { act(() => root?.unmount()); caixa?.parentNode?.removeChild(caixa); root = null; caixa = null; vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const ultimaUrl = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? "");
const urls = () => vi.mocked(fetch).mock.calls.map((c) => String(c[0]));

async function montar(props: Record<string, boolean> = {}) {
  const { DocumentosEmpresaTela } = await import("@/components/documentos-empresa/documentos-tela");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(DocumentosEmpresaTela, { podeCriar: true, podeEditar: true, podeExcluir: true, ...props })); });
  await esperar();
}

describe("Documentos da empresa: o alto da lista", () => {
  it("título, total e busca numa linha; a busca filtra e o total acompanha", async () => {
    await montar();
    const topo = $("[data-cabecalho-lista]")!;
    expect(txt(topo.querySelector("h1"))).toBe("Documentos da empresa");
    expect(txt(topo.querySelector("[data-total-lista]"))).toBe("2");
    const busca = topo.querySelector("[data-busca-lista] input") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(busca, "alvar");
      busca.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await esperar();
    expect(txt(topo.querySelector("[data-total-lista]"))).toBe("1");
  });

  it("Mostrar anteriores é o filtro único: vem da URL, vai para a API e fica à vista; desligar limpa a URL", async () => {
    nav.qs = "anteriores=1";
    await montar();
    expect(urls()).toContain("/api/documentos-empresa?anteriores=1");
    expect($("[data-mais-filtros]")).toBeNull(); // um filtro só: fica à vista, sem botão nem painel
    const caixa = $("[data-filtro-unico='anteriores'] input[type=checkbox]") as HTMLInputElement;
    expect(caixa.checked).toBe(true);
    await clicar(caixa);
    expect(ultimaUrl()).toBe("/documentos-empresa");
  });

  it("Avisos e sites de emissão no Mais ações abre a configuração; Novo documento abre o formulário", async () => {
    await montar();
    await clicar($("[data-mais-acoes]"));
    await clicar($("[data-sites-emissao]"));
    expect($("[data-campo-aviso-dias]")).toBeTruthy();
    await clicar($("[data-novo-documento]"));
    expect(txt(document.body)).toContain("Novo documento");
  });

  it("sem editar e sem criar: nem Mais opções nem Novo documento", async () => {
    await montar({ podeCriar: false, podeEditar: false });
    expect($("[data-mais-acoes]")).toBeNull();
    expect($("[data-novo-documento]")).toBeNull();
  });
});
