// @vitest-environment happy-dom
/**
 * Relatórios, item 1 (21/12) — DRE por centro de custo, regras puras e a tela num DOM de verdade:
 *  - a conta com rateio dividida pelas categorias e pelos centros, fechando no centavo; a retenção só pelos centros;
 *  - as colunas (centros com valor, inativo marcado, Sem centro de custo, Total) e o resumo com as margens;
 *  - a DRE do ano continua igual (a mesma montagem, em 12 meses e o total);
 *  - o relatório em tabela do Exportar (PDF em blocos de colunas, CSV brasileiro);
 *  - a tela: o resumo por centro, a DRE com uma coluna por centro, abrir seção e grupo, o Exportar com o período.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarDre, montarDreColunas, type CategoriaDre, type MovimentoDre } from "@/lib/financeiro/dre";
import { dividirPeloRateio, hrefDreCentros, montarDreCentros, tabelaDreCentros, arquivoDreCentros } from "@/lib/financeiro/dre-centros";
import { blocosDeColunas } from "@/lib/relatorios/tabela-exportar";
import { linhasDoCsv, nomeDaAba, textoDaCelula } from "@/lib/relatorios/tabela";
import { catalogoRelatorios } from "@/lib/financeiro/relatorios";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/financeiro/relatorios/dre-centro-custo", useSearchParams: () => new URLSearchParams("mes=2026-03") }));

const CATEGORIAS: CategoriaDre[] = [
  { id: "g301", nome: "Receitas de serviços", grupo: true, codigo: "3.01" },
  { id: "g402", nome: "Custos dos serviços", grupo: true, codigo: "4.02" },
  { id: "serv", nome: "Manutenção", grupoId: "g301" },
  { id: "mat", nome: "Materiais", grupoId: "g402" },
  { id: "mo", nome: "Mão de obra", grupoId: "g402" },
];
const CENTROS = [
  { id: "a", nome: "Obra Alfa", ativo: true },
  { id: "b", nome: "Obra Beta", ativo: true },
  { id: "z", nome: "Obra Zeta", ativo: false },
];
const mov = (tipo: "ENTRADA" | "SAIDA", valor: number, categoriaId: string, centroCustoId: string | null): MovimentoDre => ({ tipo, dia: "2026-03-10", valor, categoriaId, centroCustoId });

describe("dividirPeloRateio", () => {
  const rateio = [
    { categoriaId: "mat", valor: 600, percentual: 60, centros: [{ centroCustoId: "a", valor: 300, percentual: 50 }, { centroCustoId: "b", valor: 300, percentual: 50 }] },
    { categoriaId: "mo", valor: 400, percentual: 40, centros: [] },
  ];
  it("divide pelas linhas e pelos centros na proporção, os centavos na primeira", () => {
    const partes = dividirPeloRateio(mov("SAIDA", 333.34, "mat", "a"), rateio);
    expect(partes.map((p) => [p.categoriaId, p.centroCustoId, p.valor])).toEqual([["mat", "a", 100.01], ["mat", "b", 100], ["mo", null, 133.33]]);
    expect(Math.round(partes.reduce((s, p) => s + p.valor, 0) * 100)).toBe(33334);
  });
  it("só pelos centros (retenção): a categoria fica a do movimento", () => {
    const partes = dividirPeloRateio(mov("SAIDA", 50, "iss", "a"), rateio, true);
    expect(partes.map((p) => [p.categoriaId, p.centroCustoId, p.valor])).toEqual([["iss", "a", 15], ["iss", "b", 15], ["iss", null, 20]]);
  });
  it("sem rateio (ou uma linha só), fica como está", () => {
    const m = mov("ENTRADA", 10, "serv", "a");
    expect(dividirPeloRateio(m, [])).toEqual([m]);
    expect(dividirPeloRateio(m, [rateio[0]])).toEqual([m]);
    expect(dividirPeloRateio(m, null)).toEqual([m]);
  });
});

const D = montarDreCentros({
  categorias: CATEGORIAS, centros: CENTROS, movimentos: [
    mov("ENTRADA", 10000, "serv", "b"), mov("ENTRADA", 5000, "serv", "a"), mov("ENTRADA", 1000, "serv", null),
    mov("SAIDA", 2000, "mat", "a"), mov("SAIDA", 4000, "mo", "b"), mov("SAIDA", 300, "mat", "z"),
    mov("SAIDA", 50, "mat", "desconhecido"), // centro que não é da empresa: Sem centro de custo
  ],
});

describe("montarDreCentros", () => {
  it("as colunas: os centros com valor pelo nome (o inativo também), Sem centro de custo e o total", () => {
    expect(D.colunas.map((c) => c.nome)).toEqual(["Obra Alfa", "Obra Beta", "Obra Zeta", "Sem centro de custo"]);
    const lucro = D.linhas.find((l) => l.tipo === "resultado" && l.resultado === "LUCRO_BRUTO")!;
    expect(lucro.tipo === "resultado" && lucro.valores).toEqual([3000, 6000, -300, 950, 9650]);
  });
  it("o resumo: lucro bruto, resultado e as margens sobre a receita líquida (sem receita, sem margem)", () => {
    expect(D.resumo.map((r) => [r.receitaLiquida, r.custos, r.lucroBruto, r.margemBruta])).toEqual([
      [5000, -2000, 3000, 60], [10000, -4000, 6000, 60], [0, -300, -300, null], [1000, -50, 950, 95], [16000, -6350, 9650, 60.3],
    ]);
  });
  it("a DRE do ano é a mesma montagem: 12 meses e o total", () => {
    const ano = montarDre({ ano: 2026, categorias: CATEGORIAS, movimentos: [mov("ENTRADA", 100, "serv", "a"), { ...mov("ENTRADA", 7, "serv", "a"), dia: "2025-12-31" }] });
    const rb = ano.linhas[0];
    expect(rb.tipo === "secao" && rb.secao.valores).toEqual([0, 0, 100, 0, 0, 0, 0, 0, 0, 0, 0, 0, 100]);
    const so = montarDre({ ano: 2026, categorias: CATEGORIAS, centro: "b", movimentos: [mov("ENTRADA", 100, "serv", "a")] });
    expect(so.quantidade).toBe(0);
    expect(montarDreColunas({ colunas: 2, categorias: CATEGORIAS, movimentos: [mov("ENTRADA", 5, "serv", null)], coluna: () => 1 }).receitaBruta).toEqual([0, 5, 5]);
  });
});

describe("Exportar (relatório em tabela)", () => {
  const t = tabelaDreCentros(D, { rotuloPeriodo: "março de 2026", arquivo: arquivoDreCentros({ de: "2026-03-01", ate: "2026-03-31" }, "2026-03") });
  it("o resumo e a DRE com as seções, os grupos e as categorias recuados", () => {
    expect(t.arquivo).toBe("dre-centro-de-custo-2026-03");
    expect(t.secoes.map((s) => s.titulo)).toEqual(["Resultado por centro de custo", "DRE por centro de custo"]);
    expect(t.secoes[1].colunas.map((c) => c.titulo)).toEqual(["Descrição", "Obra Alfa", "Obra Beta", "Obra Zeta", "Sem centro de custo", "Total"]);
    expect(t.secoes[1].linhas.slice(0, 3).map((l) => [l.celulas[0], l.nivel ?? 0, l.estilo])).toEqual([
      ["01 Receitas operacionais", 0, "secao"], ["01.1 Receitas de serviços", 1, undefined], ["Manutenção", 2, undefined],
    ]);
    expect(arquivoDreCentros({ de: "2026-01-01", ate: "2026-06-30" }, null)).toBe("dre-centro-de-custo-2026-01-01-a-2026-06-30");
  });
  it("CSV brasileiro: vírgula decimal, percentual com uma casa", () => {
    const csv = linhasDoCsv(t);
    expect(csv).toContainEqual(["Obra Zeta", "0,00", "-300,00", "-300,00", "", "0,00", "-300,00", ""]);
    expect(csv).toContainEqual(["Total", "16000,00", "-6350,00", "9650,00", "60,3", "0,00", "9650,00", "60,3"]);
  });
  it("PDF: as colunas que não cabem continuam em blocos, cada um com a 1ª coluna", () => {
    expect(blocosDeColunas(6, 758)).toEqual([[1, 2, 3, 4, 5]]);
    expect(blocosDeColunas(20, 758)).toEqual([[1, 2, 3, 4, 5, 6, 7], [8, 9, 10, 11, 12, 13, 14], [15, 16, 17, 18, 19]]);
    expect(blocosDeColunas(1, 758)).toEqual([[]]);
    expect(textoDaCelula(-1234.5, "valor")).toBe("-1.234,50");
    expect(textoDaCelula(null, "percentual")).toBe("–");
    expect(nomeDaAba("DRE por centro de custo: obras/2026 [teste] e mais texto")).toHaveLength(31);
  });
  it("o endereço do Exportar leva o período", () => {
    expect(hrefDreCentros({ mes: "2026-03" }, "xlsx")).toBe("/api/financeiro/relatorios/dre-centro-custo?formato=xlsx&mes=2026-03");
    expect(hrefDreCentros({ de: "2026-01-01", ate: "2026-02-28" })).toBe("/financeiro/relatorios/dre-centro-custo?de=2026-01-01&ate=2026-02-28");
  });
  it("no catálogo, no grupo DRE, com a permissão da DRE", () => {
    const dre = catalogoRelatorios(2026).find((g) => g.id === "dre")!;
    const r = dre.relatorios.find((x) => x.id === "dre-centro-custo")!;
    expect(r).toMatchObject({ nome: "DRE por centro de custo", href: "/financeiro/relatorios/dre-centro-custo", modo: "pagina" });
    expect(r.exige).toEqual(dre.relatorios[0].exige);
  });
});

describe("a tela", () => {
  let caixa: HTMLDivElement; let root: Root;
  afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; nav.push.mockClear(); });
  const $ = (sel: string) => document.body.querySelector(sel) as HTMLElement | null;
  const $$ = (sel: string) => [...document.body.querySelectorAll(sel)];
  const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").replace(/\u00a0/g, " ").trim();

  async function montar(extra: Record<string, unknown> = {}) {
    const { DreCentrosView } = await import("@/components/financeiro/dre-centros-view");
    caixa = document.createElement("div");
    document.body.appendChild(caixa);
    root = createRoot(caixa);
    const periodo = { tipo: "mes", mes: "2026-03", de: null, ate: null, rotulo: "março de 2026", dias: { de: "2026-03-01", ate: "2026-03-31" } };
    await act(async () => { root.render(createElement(DreCentrosView, { periodo, colunas: D.colunas, linhas: D.linhas, receitaBruta: D.receitaBruta, resumo: D.resumo, quantidade: D.quantidade, comRateio: 2, ...extra } as any)); });
  }

  it("o resumo por centro, com o inativo marcado e o total", async () => {
    await montar();
    expect($$("[data-resumo-centro]").map((r) => r.getAttribute("data-resumo-centro"))).toEqual(["a", "b", "z", "sem-centro", "total"]);
    expect(txt($("[data-resumo-centro='z'] th"))).toBe("Obra Zeta(inativo)");
    expect(txt($("[data-resumo-centro='total'] [data-resumo='lucroBruto']"))).toBe("9.650,00");
    expect(txt($("[data-resumo-centro='z'] [data-resumo='margemBruta']"))).toBe("—");
    expect(txt($("[data-legenda-rateio]"))).toContain("2 contas divididas pelo rateio");
  });

  it("a DRE com um centro por coluna; a seção abre os grupos e o grupo as categorias", async () => {
    await montar();
    expect($$("[data-coluna-centro]").map(txt)).toEqual(["Obra Alfa", "Obra Beta", "Obra Zeta", "Sem centro de custo", "Total"]);
    expect($$("[data-resultado-dre='LUCRO_BRUTO'] [data-valor-dre]").map(txt)).toEqual(["3.000,00", "6.000,00", "-300,00", "950,00", "9.650,00"]);
    await act(async () => { $("[data-abrir-secao='CUSTOS']")!.click(); });
    await act(async () => { $("[data-abrir-grupo-dre='03.1 Custos dos serviços']")!.click(); });
    expect($$("[data-categoria-dre='Mão de obra'] [data-valor-dre]").map(txt)).toEqual(["0,00", "-4.000,00", "0,00", "0,00", "-4.000,00"]);
  });

  it("período sem grupo para abrir: o menu Expandir/Recolher não aparece (robô: clique sem efeito)", async () => {
    await montar({ linhas: D.linhas.map((l) => (l.tipo === "secao" ? { ...l, secao: { ...l.secao, grupos: [] } } : l)) });
    expect($$("[data-secao-dre]").length).toBeGreaterThan(0);
    expect($("[data-expandir='menu']")).toBeNull();
  });

  it("com grupo, o Expandir tudo abre até as categorias", async () => {
    await montar();
    await act(async () => { $("[data-expandir='menu']")!.click(); });
    await act(async () => { $("[data-item='expandir-tudo']")!.click(); });
    expect($$("[data-categoria-dre]").length).toBeGreaterThan(0);
  });

  it("o Exportar leva o período da tela; sem lançamento, o aviso", async () => {
    await montar();
    await act(async () => { $("[data-exportar-relatorio]")!.click(); });
    expect($("[data-exportar='xlsx']")!.getAttribute("href")).toBe("/api/financeiro/relatorios/dre-centro-custo?formato=xlsx&mes=2026-03");
    expect($("[data-exportar='pdf']")!.getAttribute("target")).toBe("_blank");
    act(() => root.unmount()); caixa.remove();
    await montar({ quantidade: 0, colunas: [], resumo: [D.resumo[D.resumo.length - 1]] });
    expect(txt($("[data-vazio]"))).toBe("Nenhum lançamento neste período.Escolha outro período.");
  });
});
