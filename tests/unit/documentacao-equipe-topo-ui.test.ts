// @vitest-environment happy-dom
/**
 * Documentação da equipe no cabeçalho padrão das listas: título com o ⓘ, total e busca pelo cliente numa linha;
 * Situação do link no painel de Filtros, com etiqueta; Novo envio como o primário padrão (BotaoNovo).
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
  usePathname: () => "/documentacao-equipe", useSearchParams: () => new URLSearchParams(nav.qs),
}));

let root: Root;
let caixa: HTMLDivElement;
beforeEach(() => { nav.replace.mockClear(); nav.qs = ""; localStorage.clear(); });
afterEach(() => { act(() => root?.unmount()); caixa?.parentNode?.removeChild(caixa); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const ultimaUrl = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? "");

const SITUACOES = [{ value: "ATIVO", label: "Link ativo" }, { value: "REVOGADO", label: "Link desativado" }];

async function montar() {
  const { ListaUrl, FiltroSelectUrl } = await import("@/components/listagem/lista-url");
  const { TopoListaEnvios } = await import("@/components/documentacao/topo-lista-envios");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(ListaUrl, { chave: "documentacao-equipe", paramBusca: "q", qAtual: "", lembrarFiltros: false,
      children: createElement(TopoListaEnvios, {
        total: 4, ajuda: "Monta o pacote com os documentos.", situacoes: SITUACOES,
        campoSituacao: createElement(FiltroSelectUrl, { param: "situacao", vazio: "Todos os links", rotulo: "Situação do link", opcoes: SITUACOES }),
      }) } as any));
  });
  await esperar();
}

describe("Documentação da equipe: o alto da lista", () => {
  it("título com o ⓘ, total, busca, Filtros e Novo envio numa linha; a linha solta saiu da página", async () => {
    await montar();
    const topo = $("[data-cabecalho-lista]")!;
    expect(txt(topo.querySelector("h1"))).toBe("Documentação da equipe");
    expect(txt(topo.querySelector("[data-total-lista]"))).toBe("4");
    expect(topo.querySelector("[data-busca-lista] input")).toBeTruthy();
    expect(topo.querySelector("[data-filtro-unico='situacao'] select")).toBeTruthy();
    const novo = topo.querySelector("[data-novo-envio]")!;
    expect(novo.getAttribute("href")).toBe("/documentacao-equipe/novo");
    expect(novo.className).toContain("btn-primary");
    const pagina = readFileSync(path.resolve(__dirname, "../../app/(dashboard)/documentacao-equipe/page.tsx"), "utf8");
    expect(pagina).toMatch(/<TopoListaEnvios/);
    expect(pagina).not.toContain("BuscaSimplesUrl");
    expect(pagina).not.toContain("data-total-envios");
  });

  it("a situação do link fica marcada no próprio campo, sem etiqueta repetindo", async () => {
    nav.qs = "situacao=REVOGADO&q=Hospital";
    await montar();
    expect($$("[data-etiqueta-filtro]").map(txt)).toEqual(["Link desativado"]);
    await clicar($("[data-tirar-etiqueta='situacao']"));
    expect(ultimaUrl()).not.toContain("situacao");
    await clicar($("[data-filtro-unico='situacao'] select"));
    expect($("[data-cartao-filtro='situacao'] select")).toBeTruthy();
  });
});
