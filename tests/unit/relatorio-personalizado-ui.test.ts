// @vitest-environment happy-dom
/**
 * A edição do relatório e a página de Relatórios (diferenças do Conta Azul, linhas 109 a 115 e 180 a 182), num DOM de
 * verdade: cada mudança vai para o endereço, Salvar grava no personalizado aberto, e a página com os grupos e a estrela.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { catalogoRelatorios } from "@/lib/financeiro/relatorios";
import { modeloPorId } from "@/lib/relatorios/modelos";
import { camposDaFonte } from "@/lib/relatorios/fontes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
const busca = vi.hoisted(() => ({ atual: "" }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/financeiro/relatorios/consulta", useSearchParams: () => new URLSearchParams(busca.atual) }));

let caixa: HTMLDivElement; let root: Root; let pedidos: [string, any][];
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)];
const render = (el: any) => act(async () => { root.render(el); });
const clicar = (el: Element | null) => act(async () => { (el as HTMLElement).click(); });
const escolher = (sel: string, v: string) => act(async () => { const s = $<HTMLSelectElement>(sel)!; s.value = v; s.dispatchEvent(new Event("change", { bubbles: true })); });
const ultimo = () => Object.fromEntries(new URLSearchParams(String(nav.replace.mock.calls.at(-1)![0]).split("?")[1]));

beforeEach(() => {
  pedidos = []; nav.replace.mockClear(); nav.push.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (u: any, o: any) => { pedidos.push([String(u), o]); return new Response("{}", { status: 200 }); }));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

describe("a edição", () => {
  const m = modeloPorId("livre-vendas")!, campos = camposDaFonte("vendas", true);
  const abrir = async (receita: any, personalizado: any = null) => {
    const { EditorRelatorio } = await import("@/components/relatorios/editor-relatorio");
    await render(createElement(EditorRelatorio, { campos, receita: { ...m.receita, ...receita }, padrao: m.receita, personalizado, nome: m.nome }));
  };

  it("acrescentar uma linha troca os textos por medidas; tirar uma coluna e o gráfico vão para o endereço", async () => {
    busca.atual = "modelo=livre-vendas&editar=1&pagina=3";
    await abrir({});
    expect($$('[data-campos-editor="colunas"] [data-campo-escolhido]').length).toBe(m.receita.colunas.length);
    expect($<HTMLSelectElement>("[data-grafico-editor]")!.disabled).toBe(true);
    await escolher('[data-adicionar-campo="linhas"]', "vendedor");
    expect(ultimo()).toMatchObject({ modelo: "livre-vendas", editar: "1", linhas: "vendedor", colunas: "bruto,desconto,liquido" });
    expect(ultimo().pagina).toBeUndefined();
    await abrir({ linhas: ["vendedor"], colunas: ["bruto", "liquido"] });
    await clicar($('[data-tirar-campo="bruto"]'));
    expect(ultimo().colunas).toBe("liquido");
    await escolher("[data-grafico-editor]", "linhas");
    expect(ultimo().grafico).toBe("linhas");
    await escolher("[data-coluna-por]", "mes");
    expect(ultimo().coluna).toBe("mes");
  });

  it("a única coluna não sai; Fechar edição só tira o editar", async () => {
    busca.atual = "modelo=livre-vendas&linhas=vendedor&editar=1";
    await abrir({ linhas: ["vendedor"], colunas: ["liquido"] });
    expect($('[data-tirar-campo="liquido"]')).toBeNull();
    await clicar($("[data-fechar-edicao]"));
    expect(ultimo()).toEqual({ modelo: "livre-vendas", linhas: "vendedor" });
  });

  it("no personalizado de quem pode alterar, Salvar grava nele e Excluir aparece; de outra pessoa, salva com outro nome", async () => {
    window.history.replaceState(null, "", "/financeiro/relatorios/consulta?modelo=livre-vendas&linhas=vendedor&mes=2026-03&editar=1&personalizado=p1");
    busca.atual = window.location.search.slice(1);
    await abrir({ linhas: ["vendedor"], colunas: ["liquido"] }, { id: "p1", nome: "Por vendedor", periodoAtual: true, podeAlterar: true });
    expect($("[data-excluir-aberto]")).toBeTruthy();
    await clicar($("[data-salvar-aberto]"));
    expect(pedidos.map(([u, o]) => [u, o.method, JSON.parse(o.body)])).toEqual([["/api/financeiro/relatorios/personalizados/p1", "PATCH", { url: "/financeiro/relatorios/consulta?modelo=livre-vendas&linhas=vendedor&periodo=mes", periodoAtual: true }]]);
    expect(ultimo().editar).toBeUndefined();
    await abrir({ linhas: ["vendedor"], colunas: ["liquido"] }, { id: "p1", nome: "Por vendedor", periodoAtual: true, podeAlterar: false });
    expect([$("[data-salvar-aberto]"), $("[data-excluir-aberto]")]).toEqual([null, null]);
    expect($("[data-editor-relatorio]")!.textContent).toContain("Salvar");
  });
});

describe("a página de Relatórios", () => {
  const r = (id: string, nome: string) => ({ id, nome, descricao: "Uma linha.", href: `/x/${id}`, modo: "pagina" as const });
  const grupos = [{ id: "dre", nome: "DRE", relatorios: [r("dre", "DRE Gerencial")] }, { id: "vendas", nome: "Vendas", relatorios: [r("v1", "Vendas por cliente"), r("v2", "Vendas por mês")] }];
  const linha = { id: "p1", nome: "Obra Centro", url: "/x", href: "/x?personalizado=p1", periodoAtual: true, relatorioId: "dre", relatorioNome: "DRE Gerencial", grupo: "DRE", resumo: "Período: o atual", criadoPor: "Ana", podeAlterar: true } as any;
  const abrir = async (extra: any = {}) => {
    const { RelatoriosView } = await import("@/components/financeiro/relatorios-view");
    await render(createElement(RelatoriosView, { grupos, agendador: true, novo: true, configura: true, personalizados: [linha], ...extra }));
  };

  it("Novo relatório personalizado antes do Agendador; abas e grupos sem contador; Configurável e a engrenagem só na DRE", async () => {
    await abrir();
    const botoes = $$("[data-novo-personalizado], [data-abrir-agendador]").map((b) => b.textContent!.trim());
    expect(botoes).toEqual(["Novo relatório personalizado", "Agendador de relatórios"]);
    expect($$("[data-faixa-abas] button, [role=tab], nav button").map((b) => b.textContent)).toEqual(["Favoritos", "Padrão", "Personalizados"]);
    expect($$("[data-abrir-grupo]").map((b) => b.textContent)).toEqual(["DREConfigurável", "Vendas"]);
    expect($$("[data-configurar-grupo]").map((a) => a.getAttribute("href"))).toEqual(["/financeiro/relatorios/dre/configurar"]);
    // Com os grupos do catálogo de verdade, a Visão de caixa também leva à configuração dela
    await abrir({ grupos: catalogoRelatorios(2026) });
    expect($$("[data-configurar-grupo]").map((a) => a.getAttribute("href"))).toEqual(["/financeiro/relatorios/dre/configurar", "/financeiro/relatorios/visao-de-caixa/configurar"]);
    await abrir({ configura: false, novo: false });
    expect([$("[data-selo-configuravel]"), $("[data-novo-personalizado]")]).toEqual([null, null]);
  });

  it("a estrela do personalizado leva para os Favoritos, dentro dos grupos abertos", async () => {
    await abrir({ abaInicial: "personalizados" });
    await clicar($('[data-favoritar-relatorio="personalizado:p1"]'));
    await clicar($$("button").find((b) => b.textContent === "Padrão")!);
    await clicar($('[data-abrir-grupo="vendas"]'));
    await clicar($('[data-favoritar-relatorio="v2"]'));
    await clicar($$("button").find((b) => b.textContent === "Favoritos")!);
    expect($$("[data-lista-favoritos] [data-grupo-relatorios]").map((g) => [g.getAttribute("data-grupo-relatorios"), $$(`[data-lista-favoritos] [data-grupo-relatorios="${g.getAttribute("data-grupo-relatorios")}"] [data-abrir-relatorio]`).map((a) => a.textContent)]))
      .toEqual([["vendas", ["Vendas por mês"]], ["personalizados", ["Obra Centro"]]]);
  });
});
