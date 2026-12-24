// @vitest-environment happy-dom
/**
 * Varredura 16/12, CO-21 (decisão do Edione: "esconder"): a proposta de contrato não se cria mais. Na lista de
 * Orçamentos, o filtro Tipo e a coluna Tipo só aparecem quando a empresa tem alguma proposta de contrato.
 * A consulta (empresa da sessão) está em orcamentos-tipo-lista-pg.test.ts.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ replace: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: nav.replace, back: () => {} }),
  usePathname: () => "/orcamentos", useSearchParams: () => new URLSearchParams(nav.qs),
}));

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
beforeEach(() => {
  nav.replace.mockClear(); nav.qs = ""; localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ valor: null }), { status: 200, headers: { "Content-Type": "application/json" } })));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); root = null; caixa = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

const TIPOS = [{ value: "COMUM", label: "Orçamento" }, { value: "PROPOSTA_CONTRATO", label: "Proposta de Contrato" }];
const CHIPS = [{ param: "situacoes", rotulo: "Situações", opcoes: [{ value: "APROVADO", label: "Aprovado" }] }];

async function montar(tipos: { value: string; label: string }[], props: object = {}) {
  const { ListaUrl } = await import("@/components/listagem/lista-url");
  const { TopoListaOrcamentos } = await import("@/components/orcamento/topo-lista-orcamentos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(ListaUrl, { chave: "orcamentos", paramBusca: "busca", qAtual: "", lembrarFiltros: false,
      children: createElement(TopoListaOrcamentos, { total: 3, podeCriar: true, tipos, chips: CHIPS, diasVencendo: null, ...props } as any) }));
  });
  await esperar();
  await clicar($("[data-mais-filtros]"));
}
const opcoes = () => $$("[data-filtro-opcao]").map((c) => c.getAttribute("data-filtro-opcao"));

describe("CO-21: o Tipo só com proposta de contrato", () => {
  it("empresa sem proposta de contrato: Mais filtros não tem Tipo", async () => {
    await montar([]);
    expect(opcoes()).toEqual(["situacoes", "item", "inativos"]);
  });

  it("empresa com proposta de contrato: o Tipo aparece como antes, com Proposta de Contrato", async () => {
    await montar(TIPOS);
    expect(opcoes()).toEqual(["situacoes", "item", "tipo", "inativos"]);
    await clicar($("[data-filtro-opcao=tipo]"));
    expect([...document.querySelectorAll("[data-filtro-caixa='tipo'] option")].map((o) => o.textContent)).toContain("Proposta de Contrato");
  });

  it("endereço antigo com ?tipo= e sem proposta: o filtro fica para dar para tirar", async () => {
    nav.qs = "tipo=PROPOSTA_CONTRATO";
    await montar([]);
    expect(opcoes()).toContain("tipo");
    expect($('[data-etiqueta-filtro="tipo"]')).not.toBeNull();
  });

  it("a coluna Tipo da tabela entra só quando há tipos (os mesmos do filtro)", () => {
    const p = fs.readFileSync(path.resolve(__dirname, "../../app/(dashboard)/orcamentos/page.tsx"), "utf8");
    expect(p).toContain("tiposDaListaOrcamentos(empresaId)");
    expect(p).toContain('...(tipos.length ? [{ id: "tipo", titulo: "Tipo"');
    expect(p).toContain("tipos={tipos}");
  });
});

describe("Nova venda só para quem aprova: a venda já nasce aprovada", () => {
  const rotulos = () => $$("a").map((a) => a.textContent?.trim().replace(/(.)Novo$/, "$1")).filter((t) => t?.startsWith("Nov"));
  it("com Aprovar: as duas vendas e o orçamento", async () => {
    await montar([], { podeVender: true });
    expect(rotulos()).toEqual(expect.arrayContaining(["Nova venda de produto", "Nova venda de serviço", "Novo orçamento"]));
  });
  it("sem Aprovar: só Novo orçamento, no botão principal", async () => {
    await montar([], { podeVender: false });
    expect(rotulos()).toEqual(["Novo orçamento"]);
    expect($("[data-nova-venda]")).toBeNull();
  });
  it("no celular, onde os botões entram em Mais ações: a venda também só para quem aprova", async () => {
    const menu = async () => {
      await act(async () => { $(".md\\:hidden [data-mais-acoes], [data-mais-acoes]")!.click(); });
      return $$("[role=menuitem]").map((m) => m.textContent?.trim());
    };
    await montar([], { podeVender: false });
    expect((await menu()).some((r) => /Nova venda/.test(r ?? ""))).toBe(false);
    act(() => root?.unmount()); document.body.innerHTML = "";
    await montar([], { podeVender: true });
    expect(await menu()).toEqual(expect.arrayContaining(["Nova venda de serviço", "Novo orçamento"]));
  });
  it("sem Criar: nenhum botão", async () => {
    await montar([], { podeCriar: false, podeVender: false });
    expect(rotulos()).toEqual([]);
  });
  it("as telas pedem Orçamentos › Aprovar para a venda", () => {
    const ler = (f: string) => fs.readFileSync(path.resolve(__dirname, "../..", f), "utf8");
    expect(ler("app/(dashboard)/orcamentos/page.tsx")).toContain('podeCriar && pode(session.user.permissoes, "orcamentos", "aprovar", session.user.role)');
    expect(ler("app/(dashboard)/orcamentos/page.tsx")).toContain('sp.negociacao === "VENDA" && podeVender');
    expect(ler("app/(dashboard)/financeiro/page.tsx")).toContain('podeVer("orcamentos", "criar") && podeVer("orcamentos", "aprovar")');
  });
});
