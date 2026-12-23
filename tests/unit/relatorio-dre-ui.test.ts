// @vitest-environment happy-dom
/**
 * DRE (e a Visão de caixa, a mesma tela) num DOM de verdade: as seções e os resultados na ordem; a seção abre os
 * grupos e o grupo abre as categorias; Expandir tudo; a análise vertical e a horizontal; o ano e o centro só valem no
 * "Filtrar relatório"; o Exportar baixa o CSV.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarDre, type CategoriaDre } from "@/lib/financeiro/dre";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/financeiro/relatorios/dre", useSearchParams: () => new URLSearchParams() }));

let caixa: HTMLDivElement; let root: Root;
beforeEach(() => { nav.push.mockClear(); });
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };
const mudar = async (el: Element | null, valor: string) => {
  await act(async () => {
    const s = el as HTMLSelectElement;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(s, valor);
    s.dispatchEvent(new Event("change", { bubbles: true }));
  });
};

const CATEGORIAS: CategoriaDre[] = [
  { id: "g301", nome: "Receitas de Vendas e de Serviços", grupo: true, codigo: "3.01" },
  { id: "g402", nome: "Despesas com Vendas e Serviços", grupo: true, codigo: "4.02" },
  { id: "servicos", nome: "Receitas de Serviços", grupoId: "g301" },
  { id: "pecas", nome: "Materiais e peças", grupoId: "g402" },
];
const d = montarDre({
  ano: 2026, categorias: CATEGORIAS, movimentos: [
    { tipo: "ENTRADA", dia: "2026-01-10", valor: 10000, categoriaId: "servicos" },
    { tipo: "ENTRADA", dia: "2026-02-10", valor: 12000, categoriaId: "servicos" },
    { tipo: "SAIDA", dia: "2026-01-15", valor: 3000, categoriaId: "pecas" },
  ],
});
const props = { base: "competencia", ano: 2026, anos: [2025, 2026, 2027], centro: null, centros: [{ id: "cc-a", nome: "Obras" }], linhas: d.linhas, receitaBruta: d.receitaBruta, quantidade: d.quantidade };

async function montar(extra: Record<string, unknown> = {}) {
  const { DreView } = await import("@/components/financeiro/dre-view");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(DreView, { ...props, ...extra } as any)); });
}

describe("DRE: a tela", () => {
  it("título, doze meses e o total; seções e resultados na ordem do CA, com os valores", async () => {
    await montar();
    expect(txt($("h1"))).toBe("DRE");
    expect($$("[data-coluna-mes]").map(txt)).toEqual([...["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"].map((m) => `${m}/2026`), "Total 2026"]);
    expect($$("[data-secao-dre], [data-resultado-dre]").map((e) => e.getAttribute("data-secao-dre") ?? e.getAttribute("data-resultado-dre"))).toEqual([
      "RECEITA_BRUTA", "DEDUCOES", "RECEITA_LIQUIDA", "CUSTOS", "LUCRO_BRUTO", "DESPESAS_OPERACIONAIS", "RESULTADO_OPERACIONAL",
      "RECEITAS_FINANCEIRAS", "DESPESAS_FINANCEIRAS", "OUTRAS_RECEITAS", "OUTRAS_DESPESAS", "RESULTADO_LIQUIDO",
    ]);
    const cel = (sel: string, mes: number) => txt($(`${sel} [data-mes="${mes}"]`));
    expect([cel('[data-secao-dre="RECEITA_BRUTA"]', 0), cel('[data-secao-dre="CUSTOS"]', 0), cel('[data-resultado-dre="LUCRO_BRUTO"]', 0)]).toEqual(["10.000,00", "-3.000,00", "7.000,00"]);
    expect(cel('[data-resultado-dre="RESULTADO_LIQUIDO"]', 12)).toBe("19.000,00");
    expect(cel('[data-secao-dre="DEDUCOES"]', 0)).toBe("–");
    expect($("[data-voltar-relatorios]")!.getAttribute("href")).toBe("/financeiro/relatorios");
  });

  it("ano sem lançamento: sem grupo para abrir, o menu Expandir/Recolher não aparece (robô: clique sem efeito)", async () => {
    const vazio = montarDre({ ano: 2019, categorias: CATEGORIAS, movimentos: [] });
    await montar({ ano: 2019, linhas: vazio.linhas, receitaBruta: vazio.receitaBruta, quantidade: vazio.quantidade });
    expect($$("[data-secao-dre]").length).toBeGreaterThan(0);
    expect($('[data-expandir="menu"]')).toBeNull();
  });

  it("a seção abre os grupos e o grupo abre as categorias; Expandir tudo e Recolher tudo", async () => {
    await montar();
    expect($$("[data-grupo-dre]")).toHaveLength(0);
    // Seção sem valor não tem o que abrir
    expect($('[data-abrir-secao="DEDUCOES"]')).toBeNull();
    await clicar($('[data-abrir-secao="RECEITA_BRUTA"]'));
    expect($$("[data-grupo-dre]").map((e) => e.getAttribute("data-grupo-dre"))).toEqual(["01.1 Receitas de Vendas e de Serviços"]);
    await clicar($('[data-abrir-grupo-dre="01.1 Receitas de Vendas e de Serviços"]'));
    expect(txt($('[data-categoria-dre="Receitas de Serviços"] [data-mes="1"]'))).toBe("12.000,00");
    await clicar($('[data-abrir-secao="RECEITA_BRUTA"]'));
    expect($$("[data-categoria-dre]")).toHaveLength(0);
    await clicar($('[data-expandir="menu"]'));
    await clicar($('[data-item="expandir-tudo"]'));
    expect($$("[data-categoria-dre]").map((e) => e.getAttribute("data-categoria-dre"))).toEqual(["Receitas de Serviços", "Materiais e peças"]);
    await clicar($('[data-expandir="menu"]'));
    await clicar($('[data-item="recolher-tudo"]'));
    expect($$("[data-grupo-dre]")).toHaveLength(0);
  });

  it("análise vertical (% da receita bruta) e horizontal (sobre o mês anterior)", async () => {
    await montar();
    expect($$("[data-av], [data-ah]")).toHaveLength(0);
    await clicar($("[data-analise-vertical]"));
    expect(txt($('[data-secao-dre="CUSTOS"] [data-av]'))).toBe("-30,0%");
    expect(txt($('[data-resultado-dre="LUCRO_BRUTO"] [data-av]'))).toBe("70,0%");
    await clicar($("[data-analise-horizontal]"));
    // fevereiro sobre janeiro: 12.000 / 10.000 = +20%
    const ahReceita = $$('[data-secao-dre="RECEITA_BRUTA"] [data-ah]').map(txt);
    expect(ahReceita[0]).toBe("—");
    expect(ahReceita[1]).toBe("20,0%");
  });

  it("ano e centro de custo só valem no Filtrar relatório", async () => {
    await montar();
    await mudar($("[data-filtro-ano]"), "2025");
    await mudar($("[data-filtro-centro]"), "cc-a");
    expect(nav.push).not.toHaveBeenCalled();
    await clicar($("[data-filtrar-relatorio]"));
    expect(nav.push).toHaveBeenCalledWith("/financeiro/relatorios/dre?ano=2025&centro=cc-a");
  });

  it("Visão de caixa: o mesmo, com o título e o endereço dela", async () => {
    await montar({ base: "caixa" });
    expect(txt($("h1"))).toBe("Visão de caixa");
    await mudar($("[data-filtro-ano]"), "2027");
    await clicar($("[data-filtrar-relatorio]"));
    expect(nav.push).toHaveBeenCalledWith("/financeiro/relatorios/visao-de-caixa?ano=2027");
  });

  it("Exportar baixa o CSV com as seções, os grupos e as categorias", async () => {
    let csv = "";
    let nome = "";
    vi.stubGlobal("URL", { ...URL, createObjectURL: (b: Blob) => { void b.text().then((t) => { csv = t; }); return "blob:x"; }, revokeObjectURL: () => {} });
    const clique = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { nome = this.download; });
    await montar();
    await clicar($("[data-exportar-dre]"));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    clique.mockRestore();
    expect(nome).toBe("dre-2026.csv");
    const linhas = csv.replace(/^﻿/, "").split("\r\n");
    expect(linhas[0].split(";")[0]).toBe("Linha");
    expect(linhas[0].split(";").at(-1)).toBe("Total 2026");
    expect(linhas[1].split(";").slice(0, 3)).toEqual(["01 (+) Receita bruta", "10000,00", "12000,00"]);
    expect(linhas).toContain(`"    Materiais e peças";-3000,00;${Array(11).fill("0,00").join(";")};-3000,00`);
  });
});
