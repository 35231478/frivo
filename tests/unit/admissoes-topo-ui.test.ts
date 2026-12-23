// @vitest-environment happy-dom
/**
 * Admissões no cabeçalho padrão das listas: título com o ⓘ, total e busca numa linha; Situação e "Mostrar admitidas e
 * canceladas" no painel de Filtros, com etiquetas; Nova admissão como o primário padrão (BotaoNovo).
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
  usePathname: () => "/admissoes", useSearchParams: () => new URLSearchParams(nav.qs),
}));

let root: Root;
let caixa: HTMLDivElement;
beforeEach(() => { nav.replace.mockClear(); nav.qs = ""; localStorage.clear(); });
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const ultimaUrl = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? "");

const SITUACOES = [{ value: "PREENCHENDO", label: "Preenchendo" }, { value: "ADMITIDO", label: "Admitido" }];

async function montar() {
  const { ListaUrl, FiltroSelectUrl, FiltroCheckUrl } = await import("@/components/listagem/lista-url");
  const { TopoListaAdmissoes } = await import("@/components/admissao/topo-lista-admissoes");
  const { NovaAdmissao } = await import("@/components/admissao/nova-admissao");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(ListaUrl, { chave: "admissoes", paramBusca: "q", qAtual: "", lembrarFiltros: false,
      children: createElement(TopoListaAdmissoes, {
        total: 12, ajuda: "O RH pré-cadastra o colaborador.", situacoes: SITUACOES,
        campoSituacao: createElement(FiltroSelectUrl, { param: "situacao", vazio: "Todas as situações", rotulo: "Situação", opcoes: SITUACOES }),
        campoConcluidas: createElement(FiltroCheckUrl, { param: "concluidas", rotulo: "Mostrar admitidas e canceladas" }),
        novo: createElement(NovaAdmissao, { naLista: true, cargos: [], validadePadrao: 7 }),
      }) } as any));
  });
  await esperar();
}

describe("Admissões: o alto da lista", () => {
  it("título com o ⓘ, total, busca, Filtros e Nova admissão numa linha; a linha solta saiu da página", async () => {
    await montar();
    const topo = $("[data-cabecalho-lista]")!;
    expect(txt(topo.querySelector("h1"))).toBe("Admissões");
    expect(txt(topo.querySelector("[data-total-lista]"))).toBe("12");
    expect(topo.querySelector("[data-busca-lista] input")).toBeTruthy();
    expect(topo.querySelector("[data-abrir-filtros]")).toBeTruthy();
    const novo = topo.querySelector("[data-nova-admissao]")!;
    expect(novo.className).toContain("btn-primary");
    expect(novo.getAttribute("title")).toBe("Nova admissão");
    const pagina = readFileSync(path.resolve(__dirname, "../../app/(dashboard)/admissoes/page.tsx"), "utf8");
    expect(pagina).toMatch(/<TopoListaAdmissoes/);
    expect(pagina).not.toContain("BuscaSimplesUrl");
    expect(pagina).not.toContain("data-total-admissoes");
  });

  it("Nova admissão abre o formulário", async () => {
    await montar();
    await clicar($("[data-nova-admissao]"));
    expect(document.body.textContent).toContain("Nova admissão");
    expect($("[role='dialog']")).toBeTruthy();
  });

  it("concluídas vira etiqueta e o X tira; o painel tem Situação e a caixa de concluídas", async () => {
    nav.qs = "concluidas=1";
    await montar();
    expect($$("[data-etiqueta-filtro]").map(txt)).toEqual(["Com admitidas e canceladas"]);
    await clicar($("[data-tirar-etiqueta='concluidas']"));
    expect(ultimaUrl()).not.toContain("concluidas");
    await clicar($("[data-abrir-filtros]"));
    expect($("[data-cartao-filtro='situacao'] select")).toBeTruthy();
    expect(txt($("[data-cartao-filtro='concluidas']"))).toContain("Mostrar admitidas e canceladas");
  });

  it("com situação escolhida: etiqueta da situação; a de concluídas não vale, mesmo vinda no endereço", async () => {
    nav.qs = "situacao=ADMITIDO&concluidas=1";
    await montar();
    expect($$("[data-etiqueta-filtro]").map(txt)).toEqual(["Situação: Admitido"]);
    await clicar($("[data-abrir-filtros]"));
    expect($("[data-cartao-filtro='concluidas'] input")).toBeNull();
    expect(txt($("[data-cartao-filtro='concluidas']"))).toContain("Só vale sem situação escolhida.");
  });
});
