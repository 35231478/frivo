// @vitest-environment happy-dom
/**
 * Relatórios, item 2 (21/12) — Margem por OS, obra e contrato, regras puras e a tela num DOM de verdade:
 *  - cada lançamento só na visão que tem a chave dele; o custo, o lucro bruto e a margem (sem receita, sem margem);
 *  - a ordem (maior receita primeiro), o mês a mês de todas as linhas ou do item escolhido;
 *  - o relatório em tabela do Exportar (o custo com o sinal, o CSV brasileiro) e o endereço com a visão e o período;
 *  - a tela: a visão, a tabela com o total, o clique que abre o mês a mês da linha e o Exportar.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  arquivoMargem, colunasMargem, rotuloNumero, hrefMargem, mesesDoPeriodo, montarMargem, dividirPorTecnico, visoesPermitidas, tabelaMargem, visaoDaUrl,
  type EntidadeMargem, type LancamentoMargem,
} from "@/lib/financeiro/margem";
import { linhasDoCsv, textoDaCelula } from "@/lib/relatorios/tabela";
import { catalogoRelatorios } from "@/lib/financeiro/relatorios";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), busca: "" }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/financeiro/relatorios/margem", useSearchParams: () => new URLSearchParams(nav.busca) }));

const ent = (id: string, rotulo: string, detalhe = "Cliente Exemplo"): [string, EntidadeMargem] => [id, { id, rotulo, detalhe, href: `/ordens/${id}` }];
const OS = new Map([ent("os1", "OS 0001"), ent("os2", "OS 0002"), ent("os3", "OS 0003")]);
const MESES = mesesDoPeriodo("2026-01-01", "2026-03-31");
const L: LancamentoMargem[] = [
  { tipo: "receita", valor: 6000, dia: "2026-03-10", os: "os1", obra: null, contrato: null },
  { tipo: "receita", valor: 20000, dia: "2026-02-20", obra: "obra1" },
  { tipo: "material", valor: 165, dia: "2026-03-05", os: "os1", obra: "obra1" },
  { tipo: "maoDeObra", valor: 160, dia: "2026-03-06", os: "os1", obra: "obra1" },
  { tipo: "despesaCampo", valor: 85.4, dia: "2026-03-06", os: "os1", obra: "obra1" },
  { tipo: "terceiros", valor: 4800, dia: "2026-03-12", obra: "obra1" },
  { tipo: "receita", valor: 4000, dia: "2026-03-10", os: "os2", contrato: "ct1" },
  { tipo: "material", valor: 24, dia: "2026-02-10", os: "os2", contrato: "ct1" },
  // Só custo: a margem fica sem valor; fora do período: só nas linhas, não no mês a mês
  { tipo: "maoDeObra", valor: 300, dia: "2026-01-15", os: "os3" },
];

describe("montarMargem", () => {
  it("por OS: cada OS com a receita, os custos, o lucro e a margem; a maior receita primeiro", () => {
    const m = montarMargem({ lancamentos: L, visao: "os", entidades: OS, meses: MESES });
    expect(m.linhas.map((l) => [l.id, l.receita, l.custo, l.lucro, l.margem])).toEqual([
      ["os1", 6000, 410.4, 5589.6, 93.2], ["os2", 4000, 24, 3976, 99.4], ["os3", 0, 300, -300, null],
    ]);
    expect(m.total).toEqual({ receita: 10000, material: 189, maoDeObra: 460, despesaCampo: 85.4, terceiros: 0, custo: 734.4, lucro: 9265.6, margem: 92.7 });
    expect(m.meses.map((x) => [x.rotulo, x.receita, x.custo])).toEqual([["jan/2026", 0, 300], ["fev/2026", 0, 24], ["mar/2026", 10000, 410.4]]);
    expect(m.item).toBeNull();
  });

  it("por obra: a receita inteira da obra e os terceiros; só o que tem a chave da obra", () => {
    const m = montarMargem({ lancamentos: L, visao: "obra", entidades: new Map([ent("obra1", "OBR-001 · Retrofit")]), meses: MESES });
    expect(m.linhas.map((l) => [l.rotulo, l.receita, l.material, l.terceiros, l.custo, l.lucro, l.margem])).toEqual([
      ["OBR-001 · Retrofit", 20000, 165, 4800, 5210.4, 14789.6, 73.9],
    ]);
  });

  it("o item escolhido: o mês a mês só dele; o item de fora da visão é ignorado", () => {
    const m = montarMargem({ lancamentos: L, visao: "os", entidades: OS, meses: MESES, item: "os2" });
    expect(m.item?.id).toBe("os2");
    expect(m.meses.map((x) => [x.mes, x.receita, x.custo, x.lucro, x.margem])).toEqual([
      ["2026-01", 0, 0, 0, null], ["2026-02", 0, 24, -24, null], ["2026-03", 4000, 0, 4000, 100],
    ]);
    expect(m.linhas).toHaveLength(3);
    expect(montarMargem({ lancamentos: L, visao: "os", entidades: OS, meses: MESES, item: "obra1" }).item).toBeNull();
  });

  it("os meses do período e a visão da URL", () => {
    expect(mesesDoPeriodo("2025-11-15", "2026-02-03")).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
    expect(mesesDoPeriodo("2026-03-01", "2026-03-31")).toEqual(["2026-03"]);
    expect([rotuloNumero("OS", "OS-0102"), rotuloNumero("OS", "102"), rotuloNumero("Contrato", "CT-7")]).toEqual(["OS-0102", "OS 102", "CT-7"]);
    expect([visaoDaUrl("obra"), visaoDaUrl("contrato"), visaoDaUrl("x"), visaoDaUrl(null)]).toEqual(["obra", "contrato", "os", "os"]);
  });
});

describe("por técnico: a OS dividida pelas horas de quem trabalhou nela", () => {
  it("3 pessoas com 1 h cada em 100,00 = 33,34 + 33,33 + 33,33; o estorno também fecha; a OS sem horas fica em Sem técnico", () => {
    const horas = new Map([["a", ["t1", "t2", "t3"].map((tecnicoId) => ({ tecnicoId, horas: 1 }))]]);
    const div = (valor: number, os = "a", tipo: any = "receita") => dividirPorTecnico([{ tipo, valor, dia: "2026-03-10", os }], horas).map((x) => [x.tecnico, x.valor]);
    expect(div(100)).toEqual([["t1", 33.34], ["t2", 33.33], ["t3", 33.33]]);
    expect(div(-10, "a", "material").reduce((s, x) => s + Math.round((x[1] as number) * 100), 0)).toBe(-1000);
    expect(div(50, "b")).toEqual([["sem-tecnico", 50]]);
    expect(div(80, "a", "maoDeObra")).toEqual([]);
  });
  it("sorteio de 2.000 OS: a soma das pessoas é sempre o valor da OS", () => {
    let x = 7; const r = () => (x = (x * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 2000; i++) {
      const quem = Array.from({ length: 1 + Math.floor(r() * 5) }, (_, k) => ({ tecnicoId: `t${k}`, horas: Math.round(r() * 90000 + 1) / 10000 }));
      const valor = Math.round(r() * 5_000_000) / 100;
      const partes = dividirPorTecnico([{ tipo: "receita", valor, dia: "2026-01-01", os: "a" }], new Map([["a", quem]]));
      expect(partes.reduce((s, p) => s + Math.round(p.valor * 100), 0)).toBe(Math.round(valor * 100));
      expect(partes.every((p) => p.valor >= 0)).toBe(true);
    }
  });
  it("a visão por técnico só aparece para quem tem Custo de pessoal", () => {
    expect([visoesPermitidas(true), visoesPermitidas(false)]).toEqual([["os", "obra", "contrato", "cliente", "tecnico"], ["os", "obra", "contrato", "cliente"]]);
    expect(colunasMargem("cliente").map((c) => c.chave)).toContain("terceiros");
    expect(colunasMargem("tecnico").map((c) => c.chave)).toContain("terceiros");
  });
});

describe("Exportar (relatório em tabela)", () => {
  const m = montarMargem({ lancamentos: L, visao: "os", entidades: OS, meses: MESES, item: "os1" });
  it("as linhas da visão com o total e o mês a mês; o custo com o sinal, como a DRE", () => {
    const t = tabelaMargem(m, { rotuloPeriodo: "01/01/2026 a 31/03/2026", arquivo: "x" });
    expect(t.filtros).toEqual(["Período: 01/01/2026 a 31/03/2026", "Visão: por OS", "OS: OS 0001 (Cliente Exemplo)", "Receita pela competência (com as retenções); custos pela data do consumo"]);
    expect(t.secoes[0].colunas.map((c) => c.titulo)).toEqual(["OS", "Cliente", "Receita", "Material", "Mão de obra", "Despesa de campo", "Terceiros", "Custo total", "Lucro bruto", "Margem"]);
    expect(t.secoes[0].linhas[0].celulas).toEqual(["OS 0001", "Cliente Exemplo", 6000, -165, -160, -85.4, 0, -410.4, 5589.6, 93.2]);
    expect(t.secoes[0].linhas.at(-1)).toMatchObject({ estilo: "total", celulas: ["Total", "", 10000, -189, -460, -85.4, 0, -734.4, 9265.6, 92.7] });
    expect(t.secoes[1].titulo).toBe("Mês a mês: OS 0001");
    expect(t.secoes[1].linhas.map((l) => l.celulas[0])).toEqual(["jan/2026", "fev/2026", "mar/2026", "Total"]);
    expect(t.secoes[1].linhas.at(-1)!.celulas).toEqual(["Total", 6000, -165, -160, -85.4, 0, -410.4, 5589.6, 93.2]);
    // Sem margem (sem receita): a célula vazia, "–" no PDF
    expect(t.secoes[0].linhas[2].celulas.at(-1)).toBeNull();
    expect(textoDaCelula(null, "percentual")).toBe("–");
    expect(linhasDoCsv(t)[2]).toEqual(["OS 0001", "Cliente Exemplo", "6000,00", "-165,00", "-160,00", "-85,40", "0,00", "-410,40", "5589,60", "93,2"]);
  });

  it("Terceiros em todas as visões (o serviço do parceiro é da OS); o arquivo e o endereço levam a visão e o período", () => {
    expect(colunasMargem("obra").map((c) => c.chave)).toContain("terceiros");
    expect(colunasMargem("contrato").map((c) => c.chave)).toContain("terceiros");
    expect(arquivoMargem("obra", { de: "2026-01-01", ate: "2026-12-31" }, null)).toBe("margem-por-obra-2026");
    expect(arquivoMargem("os", { de: "2026-03-01", ate: "2026-03-31" }, "2026-03")).toBe("margem-por-os-2026-03");
    expect(arquivoMargem("contrato", { de: "2026-01-01", ate: "2026-06-30" }, null)).toBe("margem-por-contrato-2026-01-01-a-2026-06-30");
    expect(hrefMargem({ visao: "obra", item: "p1", periodo: "ano" }, "xlsx")).toBe("/api/financeiro/relatorios/margem?formato=xlsx&visao=obra&item=p1&periodo=ano");
    expect(hrefMargem({ visao: "os", mes: "2026-03" })).toBe("/financeiro/relatorios/margem?mes=2026-03");
  });

  it("no catálogo, em Vendas, com a permissão da DRE", () => {
    const g = catalogoRelatorios(2026).find((x) => x.id === "vendas")!;
    const r = g.relatorios.find((x) => x.id === "margem")!;
    expect([r.nome, r.href, r.modo, r.exige.permissao]).toEqual(["Margem de lucro", "/financeiro/relatorios/margem", "pagina", ["financeiro", "fluxoCaixa"]]);
  });
});

describe("a tela", () => {
  let caixa: HTMLDivElement; let root: Root;
  afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; nav.push.mockClear(); nav.busca = ""; });
  const $ = (sel: string) => document.body.querySelector(sel) as HTMLElement | null;
  const $$ = (sel: string) => [...document.body.querySelectorAll(sel)];
  const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").replace(/\u00a0/g, " ").trim();
  const periodo = { tipo: "ano", mes: null, de: null, ate: null, ref: null, rotulo: "2026", dias: { de: "2026-01-01", ate: "2026-12-31" } };

  async function montar(item: string | null = null, extra: Record<string, unknown> = {}) {
    const { MargemView } = await import("@/components/financeiro/margem-view");
    const m = montarMargem({ lancamentos: L, visao: "os", entidades: OS, meses: MESES, item });
    caixa = document.createElement("div");
    document.body.appendChild(caixa);
    root = createRoot(caixa);
    await act(async () => { root.render(createElement(MargemView, { periodo, visao: m.visao, linhas: m.linhas, total: m.total, meses: m.meses, item: m.item, ...extra } as any)); });
  }

  it("a tabela da visão com o total; o custo com o sinal e a margem sem receita como —", async () => {
    await montar();
    expect($("[data-visao='os']")!.getAttribute("aria-pressed")).toBe("true");
    expect($$("[data-linha-margem]").map((r) => r.getAttribute("data-linha-margem"))).toEqual(["os1", "os2", "os3", "total"]);
    expect($$("[data-linha-margem='os1'] [data-margem]").map(txt)).toEqual(["6.000,00", "-165,00", "-160,00", "-85,40", "0,00", "-410,40", "5.589,60", "93,2%"]);
    expect(txt($("[data-linha-margem='os3'] [data-margem='margem']"))).toBe("—");
    expect($("[data-linha-margem='os3'] [data-margem='lucro']")!.className).toContain("text-atrasado");
    expect(txt($("[data-total-margem='lucro']"))).toContain("9.265,60");
    expect(txt($("[data-linha-margem='os1'] [data-abrir-entidade]"))).toBe("OS 0001");
  });

  it("o clique na linha abre o mês a mês dela (com o período da tela); a visão troca e limpa o item", async () => {
    await montar();
    await act(async () => { ($("[data-linha-margem='os2']") as HTMLElement).click(); });
    expect(nav.push).toHaveBeenLastCalledWith("/financeiro/relatorios/margem?periodo=ano&item=os2");
    await act(async () => { $("[data-visao='obra']")!.click(); });
    expect(nav.push).toHaveBeenLastCalledWith("/financeiro/relatorios/margem?periodo=ano&visao=obra");
  });

  it("com o item: o mês a mês dele e o X que volta para todas; o Exportar leva o item", async () => {
    nav.busca = "periodo=ano&item=os2";
    await montar("os2");
    expect(txt($("[data-item-margem]"))).toBe("OS 0002");
    expect($$("[data-mes-margem]").map((r) => txt(r.querySelector("[data-margem='lucro']")))).toEqual(["0,00", "-24,00", "4.000,00"]);
    await act(async () => { $("[data-limpar-item]")!.click(); });
    expect(nav.push).toHaveBeenLastCalledWith("/financeiro/relatorios/margem?periodo=ano");
    await act(async () => { $("[data-exportar-relatorio]")!.click(); });
    expect($("[data-exportar='xlsx']")!.getAttribute("href")).toBe("/api/financeiro/relatorios/margem?formato=xlsx&item=os2&periodo=ano");
  });

  it("sem valor no período, o aviso", async () => {
    await montar(null, { linhas: [], total: { receita: 0, material: 0, maoDeObra: 0, despesaCampo: 0, terceiros: 0, custo: 0, lucro: 0, margem: null } });
    expect(txt($("[data-vazio]"))).toBe("Nenhuma receita nem custo neste período.Escolha outro período.");
    expect($("[data-mes-a-mes]")).toBeNull();
  });
});
