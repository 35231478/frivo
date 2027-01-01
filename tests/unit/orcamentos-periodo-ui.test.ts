// @vitest-environment happy-dom
/**
 * Orçamentos — o alto da lista (cabeçalho padrão), o período e os contadores do funil, num DOM de verdade:
 *  - os quatro quadros na ordem do Conta Azul (Cancelados · Previstos · Aprovados · Total do período), com quantidade e
 *    R$, sempre à vista, zerados também; clicar põe o card na URL (sem perder o resto), clicar de novo tira;
 *  - os filtros do painel e os atalhos viram etiquetas com X;
 *  - ‹ › trocam o mês pela data de criação (o mês atual sai da URL); "Todo o período";
 *  - "Ver todo o período" do vazio.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: () => {}, replace: nav.replace, back: () => {} }),
  usePathname: () => "/orcamentos", useSearchParams: () => new URLSearchParams(nav.qs),
}));

let root: Root;
let caixa: HTMLDivElement;
beforeEach(() => {
  nav.replace.mockClear(); nav.qs = ""; localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-15T15:00:00.000Z"));
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ valor: null }), { status: 200, headers: { "Content-Type": "application/json" } })));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const ultimaUrl = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? "");

const resumo = { CANCELADO: { q: 2, v: 1600 }, PREVISTO: { q: 5, v: 1750 }, APROVADO: { q: 2, v: 1100 }, TOTAL: { q: 7, v: 2850 } };
const NOV = { tipo: "mes", mes: "2026-11", de: null, ate: null, rotulo: "Novembro de 2026" } as const;

async function montar(props: Record<string, unknown> = {}, comVazio = false) {
  const { ListaUrl } = await import("@/components/listagem/lista-url");
  const { AtalhosOrcamentos, QuadrosOrcamentos, VerTodoPeriodo } = await import("@/components/orcamento/orcamentos-periodo");
  const { TopoListaOrcamentos } = await import("@/components/orcamento/topo-lista-orcamentos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(ListaUrl, { chave: "orcamentos", paramBusca: "busca", qAtual: "", lembrarFiltros: false, children: [
      createElement(TopoListaOrcamentos, { key: "t", total: 8, podeCriar: true, tipos: [{ value: "SERVICO", label: "Serviço" }], chips: CHIPS, diasVencendo: null, periodo: NOV, atalhos: createElement(AtalhosOrcamentos, props as any) } as any),
      createElement(QuadrosOrcamentos, { key: "q", resumo: (props.resumo as any) ?? resumo }),
      comVazio ? createElement(VerTodoPeriodo, { key: "v" }) : null,
    ] }));
  });
  await esperar();
}

const CHIPS = [
  { param: "situacoes", rotulo: "Situações", opcoes: [{ value: "APROVADO", label: "Aprovado" }, { value: "RECUSADO", label: "Recusado" }] },
  { param: "clienteId", rotulo: "Cliente", opcoes: [{ value: "c1", label: "Hospital" }, { value: "c2", label: "Hotel" }], busca: true },
];

describe("Orçamentos: o alto da lista, o período e os contadores do funil", () => {
  it("cabeçalho padrão: título, total, busca, Filtros, Mais opções › Exportar e Novo orçamento; sem Atualizar", async () => {
    nav.qs = "busca=hospital";
    await montar();
    const topo = $("[data-cabecalho-lista]")!;
    expect(txt(topo.querySelector("h1"))).toBe("Orçamentos");
    expect(txt(topo.querySelector("[data-total-lista]"))).toBe("8");
    // A pesquisa mora na linha dos filtros, embaixo do título, como no Conta Azul: rótulo em cima e a lupa num botão
    expect(topo.querySelector("input")).toBeNull();
    const linha = $("[data-linha-pesquisa]")!;
    expect(txt(linha.querySelector("[data-periodo-rotulo-tela]"))).toBe("Período");
    expect(txt(linha.querySelector("[data-busca-caixa] > span"))).toBe("Pesquisar no período selecionado");
    expect(linha.querySelector('input[aria-label="Pesquisar orçamentos"]')!.getAttribute("placeholder")).toBe("Pesquisar");
    expect(linha.querySelector("[data-botao-lupa]")).not.toBeNull();
    expect(txt(linha)).toContain("Tipo de negociaçãoTodosVendasOrçamentosMais filtros");
    expect(topo.querySelector("[data-novo-orcamento]")!.getAttribute("href")).toBe("/orcamentos/novo");
    expect($("[data-atualizar-orcamentos]")).toBeNull();
    expect($("[data-chips-orcamentos]")).toBeNull(); // os chips moram no painel Filtros
    await clicar(topo.querySelector("[data-mais-acoes]"));
    expect($("[data-menu-acoes] [data-exportar-orcamentos]")!.getAttribute("href")).toBe("/api/orcamentos/exportar?busca=hospital");
  });

  it("os quatro quadros do período, zerados também, com quantidade e R$; clicar filtra sem perder a busca e vira etiqueta", async () => {
    nav.qs = "busca=hospital";
    await montar({ resumo: { ...resumo, CANCELADO: { q: 0, v: 0 } } });
    expect($$("[data-quadros-orcamentos] [data-card-rotulo]").map(txt)).toEqual(["Cancelados (0)", "Previstos (5)", "Aprovados (2)", "Total do período (7)"]);
    expect($$("[data-quadros-orcamentos] [data-card-valor]").map((c) => txt(c).replace(/\s/g, " "))).toEqual(["R$ 0,00", "R$ 1.750,00", "R$ 1.100,00", "R$ 2.850,00"]);
    await clicar($("[data-card=PREVISTO]"));
    expect(ultimaUrl()).toBe("/orcamentos?busca=hospital&card=PREVISTO");
    act(() => root.unmount()); caixa.remove();
    nav.qs = "busca=hospital&card=PREVISTO";
    await montar();
    expect($("[data-card=PREVISTO]")!.getAttribute("aria-pressed")).toBe("true");
    expect(txt($('[data-etiqueta-filtro="card"]'))).toBe("Previstos");
    await clicar($("[data-card=PREVISTO]"));
    expect(ultimaUrl()).toBe("/orcamentos?busca=hospital");
  });

  it("Aguardando pedido: contador ao lado (quando a empresa usa) e etiqueta quando ligado", async () => {
    await montar({ resumoPedido: { quantidade: 2, total: 1500 } });
    expect(txt($("[data-contador=pedido]"))).toMatch(/^2Aguardando pedido · R\$\s?1\.500,00$/);
    await clicar($("[data-contador=pedido]"));
    expect(ultimaUrl()).toMatch(/^\/orcamentos\?pedido=/);
  });

  it("os filtros de várias escolhas viram etiquetas; X tira um; Limpar filtros tira todos e os atalhos, menos a busca", async () => {
    nav.qs = "busca=hospital&situacoes=APROVADO,RECUSADO&clienteId=c2&tipo=SERVICO&inativos=1&card=TOTAL";
    await montar();
    expect($$("[data-etiqueta-filtro]").map(txt)).toEqual(["Situações: 2 escolhidos", "Cliente: Hotel", "Tipo: Serviço", "Com os cancelados", "Total do período"]);
    await clicar($('[data-tirar-etiqueta="clienteId"]'));
    expect(ultimaUrl()).toBe("/orcamentos?busca=hospital&situacoes=APROVADO%2CRECUSADO&tipo=SERVICO&inativos=1&card=TOTAL");
    await clicar($("[data-limpar-filtros]"));
    expect(ultimaUrl()).toBe("/orcamentos?busca=hospital");
    // no menu, escolher abre o campo; marcar uma opção vale na hora
    act(() => root.unmount()); caixa.remove(); nav.qs = "";
    await montar();
    await clicar($("[data-mais-filtros]"));
    await clicar($("[data-filtro-opcao=clienteId]"));
    await clicar($('[data-lista-chip="clienteId"] [data-opcao-chip="c1"]'));
    expect(ultimaUrl()).toBe("/orcamentos?clienteId=c1");
  });

  it("período pela criação: ‹ › (o mês atual sai da URL), todo o período e o ⓘ do período", async () => {
    await montar();
    expect(txt($("[data-mes-rotulo]"))).toBe("Novembro de 2026");
    await clicar($("[data-mes-anterior]"));
    expect(ultimaUrl()).toBe("/orcamentos?mes=2026-10");
    await clicar($("[data-periodo-menu]"));
    await clicar($("[data-todo-periodo]"));
    expect(ultimaUrl()).toBe("/orcamentos?periodo=todos");
    expect($("[data-periodo] [data-dica]")).not.toBeNull();
  });

  it("vazio: 'Ver todo o período' leva a todo o período", async () => {
    nav.qs = "mes=2026-10&busca=antiga";
    await montar({}, true);
    await clicar($("[data-ver-todo-periodo]"));
    expect(ultimaUrl()).toBe("/orcamentos?busca=antiga&periodo=todos");
  });

  it("sem resposta há 7 e 15 dias (24/12): o atalho filtra de qualquer período, desliga no segundo toque e some sem nenhum", async () => {
    const { ListaUrl } = await import("@/components/listagem/lista-url");
    const { AtalhosOrcamentos } = await import("@/components/orcamento/orcamentos-periodo");
    const abrir = async (semResposta: { 7: number; 15: number }) => {
      caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
      await act(async () => { root.render(createElement(ListaUrl, { chave: "orcamentos", paramBusca: "busca", qAtual: "", lembrarFiltros: false, children: createElement(AtalhosOrcamentos, { semResposta }) } as any)); });
      await esperar();
    };
    const botao = (dias: number) => $$("button").find((b) => txt(b).includes(`Sem resposta há ${dias} dias`)) ?? null;
    nav.qs = "mes=2026-10";
    await abrir({ 7: 5, 15: 2 });
    expect(txt(botao(7))).toContain("5");
    await clicar(botao(15));
    expect(ultimaUrl()).toContain("semResposta=15");
    expect(ultimaUrl()).toContain("periodo=todos");
    expect(ultimaUrl()).not.toContain("mes=");
    act(() => root.unmount()); caixa.remove();
    nav.qs = "semResposta=15&periodo=todos";
    await abrir({ 7: 0, 15: 0 });
    expect(botao(7)).toBeNull(); // zerado não ocupa a linha; o ligado continua, para poder desligar
    await clicar(botao(15));
    expect(ultimaUrl()).not.toContain("semResposta");
  });

  it("até três atalhos vão para a barra da tabela no computador; com mais, ficam na linha dos filtros", async () => {
    const { ListaUrl } = await import("@/components/listagem/lista-url");
    const { AtalhosOrcamentos } = await import("@/components/orcamento/orcamentos-periodo");
    const abrir = async (dados: Record<string, unknown>) => {
      caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
      const os = [createElement(AtalhosOrcamentos, { key: "f", ...dados, naBarra: true }), createElement(AtalhosOrcamentos, { key: "b", ...dados, lugar: "barra" })];
      await act(async () => { root.render(createElement(ListaUrl, { chave: "orcamentos", paramBusca: "busca", qAtual: "", lembrarFiltros: false, children: os } as any)); });
      await esperar();
      return $$("[data-contadores-lista]").map((c) => [/(^| )hidden/.test(c.className), c.className.includes("min-[1366px]:hidden"), c.children.length]);
    };
    nav.qs = "";
    // zerado não conta: três à vista
    expect(await abrir({ semResposta: { 7: 5, 15: 2 }, descontos: 1, vistorias: 0 })).toEqual([[false, true, 3], [true, false, 3]]);
    act(() => root.unmount()); caixa.remove();
    expect(await abrir({ semResposta: { 7: 5, 15: 2 }, descontos: 1, vistorias: 4 })).toEqual([[false, false, 4]]);
  });
});
