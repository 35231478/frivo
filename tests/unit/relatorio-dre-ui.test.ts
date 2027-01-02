// @vitest-environment happy-dom
/**
 * DRE (e a Visão de caixa, a mesma tela) num DOM de verdade: as seções e os resultados na ordem; a seção abre os
 * grupos e o grupo abre as categorias, já abertos; a análise vertical e a horizontal; o ano, a data, a periodicidade e as
 * pílulas valem ao escolher; o valor abre os lançamentos que o formam; o Exportar é um menu com os filtros da tela.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { gruposDaEstrutura, montarDreColunas, type CategoriaDre } from "@/lib/financeiro/dre";
import { chaveHojeBR } from "@/lib/fuso";
import { SEM_FILTRO_DRE, colunasDoAno } from "@/lib/financeiro/dre-filtros";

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
// Só os períodos com movimento: janeiro, fevereiro e abril
const MESES = [0, 1, 3];
const d = montarDreColunas({
  colunas: 3, categorias: CATEGORIAS, coluna: (m) => MESES.indexOf(Number(m.dia.slice(5, 7)) - 1), movimentos: [
    { tipo: "ENTRADA", dia: "2026-01-10", valor: 10000, categoriaId: "servicos" },
    { tipo: "ENTRADA", dia: "2026-02-10", valor: 12000, categoriaId: "servicos" },
    { tipo: "ENTRADA", dia: "2026-04-10", valor: 6000, categoriaId: "servicos" },
    { tipo: "SAIDA", dia: "2026-01-15", valor: 3000, categoriaId: "pecas" },
  ],
});
const params = { ano: 2026, periodicidade: "mensal", por: "competencia", ...SEM_FILTRO_DRE };
const props = {
  base: "competencia", params, colunas: MESES.map((i) => colunasDoAno(2026, "mensal")[i]), linhas: d.linhas, receitaBruta: d.receitaBruta, quantidade: d.quantidade,
  opcoes: { grupos: [{ valor: "g301", rotulo: "3.01 Receitas de Vendas e de Serviços" }, { valor: "g402", rotulo: "4.02 Despesas com Vendas e Serviços" }], centros: [{ valor: "cc-a", rotulo: "Obras" }, { valor: "cc-b", rotulo: "Frota" }], pessoas: [{ valor: "Hotel, Lda", rotulo: "Hotel, Lda" }] },
};
const GRUPO = "01.1 Receitas de Vendas e de Serviços";

async function montar(extra: Record<string, unknown> = {}) {
  const { DreView } = await import("@/components/financeiro/dre-view");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(DreView, { ...props, ...extra } as any)); });
}
const cel = (sel: string, periodo: string) => txt($(`${sel} [data-periodo="${periodo}"]`));

describe("DRE: a tela", () => {
  it("só os meses com movimento e o total; seções e resultados na ordem do CA; o zero é 0,00", async () => {
    await montar();
    expect(txt($("h1"))).toBe("DRE Gerencial");
    expect($$("[data-coluna-periodo]").map(txt)).toEqual(["jan/2026", "fev/2026", "abr/2026", "Total 2026"]);
    expect($$("[data-secao-dre], [data-resultado-dre]").map((e) => e.getAttribute("data-secao-dre") ?? e.getAttribute("data-resultado-dre"))).toEqual([
      "RECEITA_BRUTA", "RECEITA_BRUTA_TOTAL", "DEDUCOES", "RECEITA_LIQUIDA", "CUSTOS", "LUCRO_BRUTO", "DESPESAS_OPERACIONAIS", "RESULTADO_OPERACIONAL",
      "RECEITAS_FINANCEIRAS", "RESULTADO_COM_RECEITAS_FINANCEIRAS", "DESPESAS_FINANCEIRAS", "RESULTADO_FINANCEIRO",
      "OUTRAS_RECEITAS", "RESULTADO_COM_OUTRAS_RECEITAS", "OUTRAS_DESPESAS", "RESULTADO_LIQUIDO",
    ]);
    expect([cel('[data-secao-dre="RECEITA_BRUTA"]', "2026-01-01"), cel('[data-secao-dre="CUSTOS"]', "2026-01-01"), cel('[data-resultado-dre="LUCRO_BRUTO"]', "2026-01-01")]).toEqual(["10.000,00", "-3.000,00", "7.000,00"]);
    expect(cel('[data-resultado-dre="RESULTADO_LIQUIDO"]', "total")).toBe("25.000,00");
    expect(cel('[data-secao-dre="DEDUCOES"]', "2026-01-01")).toBe("0,00");
    expect($("[data-voltar-relatorios]")!.getAttribute("href")).toBe("/financeiro/relatorios");
    expect($("[data-acessar-outro]")).toBeTruthy();
  });

  it("137: os títulos das engrenagens são os do Conta Azul", async () => {
    await montar();
    expect($$("[data-titulo-coluna]").map((e) => [e.getAttribute("data-titulo-coluna"), txt(e)])).toEqual([["linhas", "DRE"], ["categorias", "Categoria"], ["meses", "Mês de competência"]]);
  });

  it("ano sem lançamento: sem grupo para abrir, o Expandir tudo fica desligado (robô: clique sem efeito)", async () => {
    const vazio = montarDreColunas({ colunas: 0, categorias: CATEGORIAS, coluna: () => -1, movimentos: [] });
    await montar({ colunas: [], linhas: vazio.linhas, receitaBruta: vazio.receitaBruta, quantidade: vazio.quantidade });
    expect($$("[data-secao-dre]").length).toBeGreaterThan(0);
    expect($<HTMLButtonElement>("[data-expandir-tudo]")!.disabled).toBe(true);
    expect($("[data-dre-vazia]")).toBeTruthy();
  });

  it("abre com todos os níveis; cada linha fecha e abre, e um ícone só faz com todas", async () => {
    await montar();
    expect($$("[data-grupo-dre]").map((e) => e.getAttribute("data-grupo-dre"))).toEqual([GRUPO, "03.1 Despesas com Vendas e Serviços"]);
    expect($$("[data-categoria-dre]").map((e) => e.getAttribute("data-categoria-dre"))).toEqual(["Receitas de Serviços", "Materiais e peças"]);
    // Seção sem valor não tem o que abrir
    expect($('[data-abrir-secao="DEDUCOES"]')).toBeNull();
    expect(cel('[data-categoria-dre="Receitas de Serviços"]', "2026-02-01")).toBe("12.000,00");
    await clicar($(`[data-abrir-grupo-dre="${GRUPO}"]`));
    expect($$("[data-categoria-dre]")).toHaveLength(1);
    await clicar($('[data-abrir-secao="RECEITA_BRUTA"]'));
    expect($$("[data-grupo-dre]")).toHaveLength(1);
    await clicar($('[data-expandir-tudo="fechado"]'));
    expect($$("[data-categoria-dre]")).toHaveLength(2);
    await clicar($('[data-expandir-tudo="aberto"]'));
    expect($$("[data-grupo-dre]")).toHaveLength(0);
  });

  it("análise vertical (% da receita bruta) e horizontal (só sobre o mês logo antes)", async () => {
    await montar();
    expect($$("[data-av], [data-ah]")).toHaveLength(0);
    await clicar($("[data-analise-vertical]"));
    expect(txt($('[data-secao-dre="CUSTOS"] [data-av]'))).toBe("-30,0%");
    expect(txt($('[data-resultado-dre="LUCRO_BRUTO"] [data-av]'))).toBe("70,0%");
    await clicar($("[data-analise-horizontal]"));
    // fevereiro sobre janeiro: +20%; abril não compara com fevereiro (março não tem movimento)
    expect($$('[data-secao-dre="RECEITA_BRUTA"] [data-ah]').map(txt)).toEqual(["—", "20,0%", "—", "—"]);
    expect($$("[data-total-ano-anterior]")).toHaveLength(0);
  });

  it("a análise horizontal do Total é contra o ano anterior: o percentual, o valor de lá e o ano no título", async () => {
    await montar({ anoAnterior: { [d.linhas.flatMap((l) => (l.tipo === "secao" && l.secao.secao === "RECEITA_BRUTA" ? [l.secao.id] : []))[0]]: 20000 } });
    await clicar($("[data-analise-horizontal]"));
    // 28.000 contra 20.000; os meses continuam contra o mês logo antes
    expect($$('[data-secao-dre="RECEITA_BRUTA"] [data-ah]').map(txt)).toEqual(["—", "20,0%", "—", "40,0%20.000,00"]);
    expect($$("thead th").map(txt).filter((t) => t.startsWith("AH%"))).toEqual(["AH%", "AH%", "AH%", "AH% 2025"]);
    // Sem lançamento no ano anterior, um traço
    expect(txt($$('[data-secao-dre="CUSTOS"] [data-ah]').at(-1)!)).toBe("—");
  });

  it("ano, data e periodicidade valem ao escolher", async () => {
    await montar();
    await clicar($("[data-periodo-anterior]"));
    expect(nav.push).toHaveBeenLastCalledWith("/financeiro/relatorios/dre?ano=2025");
    await clicar($("[data-periodo-seguinte]"));
    expect(nav.push).toHaveBeenLastCalledWith("/financeiro/relatorios/dre?ano=2027");
    await mudar($('[data-escolha="por"]'), "vencimento");
    expect(nav.push).toHaveBeenLastCalledWith("/financeiro/relatorios/dre?ano=2026&filtro=vencimento");
    await mudar($('[data-escolha="periodicidade"]'), "trimestral");
    expect(nav.push).toHaveBeenLastCalledWith("/financeiro/relatorios/dre?ano=2026&periodicidade=trimestral");
    await clicar($("[data-atualizar-relatorio]"));
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("as três pílulas, com o que está marcado; os outros filtros ficam no endereço", async () => {
    await montar({ params: { ...params, centros: ["cc-a"] } });
    expect($$("[data-pilulas-relatorio] [data-chip]").map((e) => e.getAttribute("data-chip"))).toEqual(["grupos", "centros", "pessoas"]);
    expect(txt($('[data-chip="centros"] [data-chip-rotulo]'))).toBe("Obras");
    await clicar($("[data-periodo-anterior]"));
    expect(nav.push).toHaveBeenLastCalledWith("/financeiro/relatorios/dre?ano=2025&centro=cc-a");
  });

  it("a DRE de um mês: as setas andam o mês, o menu troca para o ano, a coluna Valor no fim e a análise sobre o mês anterior", async () => {
    const m = montarDreColunas({
      colunas: 1, categorias: CATEGORIAS, coluna: () => 0, movimentos: [{ tipo: "ENTRADA", dia: "2026-12-10", valor: 6000, categoriaId: "servicos" }],
      vazios: gruposDaEstrutura(CATEGORIAS),
    });
    await montar({ params: { ...params, mes: "2026-12" }, colunas: colunasDoAno(2026, "mensal").slice(11), linhas: m.linhas, receitaBruta: m.receitaBruta, quantidade: 1, anterior: { RECEITA_BRUTA: 5000 } });
    expect(txt($("[data-periodo-dre-rotulo]"))).toBe("Dezembro de 2026");
    expect($$("[data-coluna-periodo]").map(txt)).toEqual(["dez/2026", "Valor"]);
    // Num mês só não há periodicidade nem lista de períodos
    expect($('[data-escolha="periodicidade"]')).toBeNull();
    expect($('[data-titulo-coluna="meses"]')).toBeNull();
    // O grupo sem valor aparece zerado, com a linha Sem lançamentos; o zero não abre nada
    expect($$("[data-grupo-dre]").map((e) => e.getAttribute("data-grupo-dre"))).toEqual([GRUPO, "03.1 Despesas com Vendas e Serviços"]);
    expect($$("[data-sem-lancamentos-dre]").map(txt)).toEqual(["Sem lançamentos0,000,00"]);
    expect($("[data-sem-lancamentos-dre] button")).toBeNull();
    await clicar($("[data-analise-horizontal]"));
    expect($$('[data-secao-dre="RECEITA_BRUTA"] [data-ah]').map(txt)).toEqual(["20,0%", "—"]);
    expect($$('[data-secao-dre="CUSTOS"] [data-ah]').map(txt)).toEqual(["—", "—"]);
    await clicar($("[data-periodo-seguinte]"));
    expect(nav.push).toHaveBeenLastCalledWith("/financeiro/relatorios/dre?mes=2027-01");
    await clicar($("[data-escolher-periodo]"));
    const ano = chaveHojeBR().slice(0, 4);
    await clicar($('[data-item="periodo-ano"]'));
    expect(nav.push).toHaveBeenLastCalledWith(`/financeiro/relatorios/dre?ano=${ano}`);
  });

  it("Visão de caixa: o mesmo, com o título e o endereço dela, sempre pela baixa", async () => {
    await montar({ base: "caixa", params: { ...params, por: "baixa" } });
    expect(txt($("h1"))).toBe("Visão de caixa");
    expect($<HTMLSelectElement>('[data-escolha="por"]')!.disabled).toBe(true);
    await clicar($("[data-ano-seguinte]"));
    expect(nav.push).toHaveBeenLastCalledWith("/financeiro/relatorios/visao-de-caixa?ano=2027");
  });

  it("Exportar é um menu com PDF, Excel e CSV, com os filtros da tela", async () => {
    await montar({ params: { ...params, periodicidade: "semestral", pessoas: ["Hotel, Lda"] } });
    await clicar($("[data-exportar-relatorio]"));
    expect($$("[data-exportar]").map((e) => e.getAttribute("data-exportar"))).toEqual(["pdf", "xlsx", "csv"]);
    expect($('[data-exportar="xlsx"]')!.getAttribute("href")).toBe("/api/financeiro/relatorios/dre?ano=2026&periodicidade=semestral&pessoa=Hotel%2C+Lda&base=competencia&formato=xlsx");
  });

  it("clicar no valor abre os lançamentos que o formam; o zero não abre", async () => {
    const busca = vi.fn(async (url: string) => new Response(JSON.stringify(url.includes("/lancamentos") ? {
      titulo: "03 Custos dos serviços e das vendas", periodo: "jan/2026", filtros: ["Data: Competência"], total: -3000, links: [{ rotulo: "Relação de contas do mês", href: "/x" }],
      linhas: [{ chave: "p-1", dia: "2026-01-15", descricao: "Compressor", nome: "Frio Peças", numero: "", categoria: "Materiais e peças", centro: "", href: "/financeiro/contas-pagar?conta=p1", valor: -3000, valorConta: -4500 }],
    } : { grupos: [] })));
    vi.stubGlobal("fetch", busca);
    await montar();
    expect($('[data-secao-dre="DEDUCOES"] [data-abrir-valor]')).toBeNull();
    await clicar($('[data-secao-dre="CUSTOS"] [data-periodo="2026-01-01"] [data-abrir-valor]'));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(busca.mock.calls.map((c) => c[0])).toContain("/api/financeiro/relatorios/dre/lancamentos?ano=2026&base=competencia&linha=CUSTOS&periodo=2026-01-01");
    expect($$("[data-lancamento-valor]")).toHaveLength(1);
    expect($("[data-abrir-lancamento]")!.getAttribute("href")).toBe("/financeiro/contas-pagar?conta=p1");
    expect(txt($("[data-total-valor]"))).toBe("-3.000,00");
    expect(txt($("[data-lancamento-valor]"))).toContain("4.500,00");
  });

  it("tela cheia: abre no ícone e o Esc sai", async () => {
    await montar();
    await clicar($("[data-tela-cheia]"));
    expect($("[data-quadro-relatorio]")!.getAttribute("data-quadro-relatorio")).toBe("tela-cheia");
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    expect($("[data-quadro-relatorio]")!.getAttribute("data-quadro-relatorio")).toBe("pagina");
  });
});

describe("DRE no celular", () => {
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
  /** Cada coluna com 100 px, na ordem da tabela */
  async function rolagemAoAbrir(celular: boolean) {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-04-20T15:00:00Z") });
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: celular && q.includes("max-width"), addEventListener() {}, removeEventListener() {} }));
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (this: HTMLElement) {
      return 100 * [...(this.parentElement?.children ?? [])].indexOf(this);
    });
    await montar();
    return $("[data-rolagem-relatorio]")!.scrollLeft;
  }

  it("a tabela abre no mês de hoje", async () => { expect(await rolagemAoAbrir(true)).toBe(200); });
  it("no computador, abre no começo", async () => { expect(await rolagemAoAbrir(false)).toBe(0); });

  it("só o ano à vista; Mais filtros mostra a data, a periodicidade e as análises", async () => {
    await montar();
    const barra = $("[data-barra-dre]")!;
    expect($$("[data-filtro-extra] select, [data-filtro-extra] input").length).toBe(4);
    expect(barra.className).toContain("[data-filtro-extra]");
    await clicar($("[data-mais-filtros-dre]"));
    expect(barra.className).not.toContain("[data-filtro-extra]");
  });
});

describe("02/01: o topo da DRE numa linha a menos", () => {
  it("a volta e Acessar outro relatório dividem a linha com o texto da base; nada sai da tela", async () => {
    await montar();
    const linha = $("[data-legenda-dre]")!.closest("div")!;
    expect(linha.className).toContain("md:flex");
    expect(linha.querySelector("[data-voltar-relatorios]")).toBeTruthy();
    expect(linha.querySelector("[data-acessar-outro]")).toBeTruthy();
    expect(txt($("[data-barra-dre]"))).toContain("Filtrar período por");
  });
});
