// @vitest-environment happy-dom
/**
 * Orçamentos — o alto da lista (cabeçalho padrão), o período e os contadores do funil, num DOM de verdade:
 *  - contadores compactos na ordem (Em aberto · Aprovados · Recusados · Vencidos · Total), com quantidade e R$, só
 *    os que têm orçamento (o Total sempre); clicar põe o card na URL (sem perder o resto), clicar de novo tira;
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

const resumo = { EM_ABERTO: { q: 3, v: 750 }, APROVADO: { q: 2, v: 1100 }, RECUSADO: { q: 1, v: 700 }, VENCIDO: { q: 1, v: 800 }, TOTAL: { q: 8, v: 3550 } };
const NOV = { tipo: "mes", mes: "2026-11", de: null, ate: null, rotulo: "Novembro de 2026" } as const;

async function montar(props: Record<string, unknown> = {}, comVazio = false) {
  const { ListaUrl } = await import("@/components/listagem/lista-url");
  const { FaixaOrcamentos, VerTodoPeriodo } = await import("@/components/orcamento/orcamentos-periodo");
  const { TopoListaOrcamentos } = await import("@/components/orcamento/topo-lista-orcamentos");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(ListaUrl, { chave: "orcamentos", paramBusca: "busca", qAtual: "", lembrarFiltros: false, children: [
      createElement(TopoListaOrcamentos, { key: "t", total: 8, podeCriar: true, tipos: [{ value: "SERVICO", label: "Serviço" }], chips: CHIPS, diasVencendo: null } as any),
      createElement("div", { key: "f", "data-faixa": true }, createElement(FaixaOrcamentos, { periodo: NOV, resumo, ...props } as any)),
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
  it("cabeçalho padrão: título, total, busca, Filtros, Mais ações › Exportar e Novo orçamento; sem Atualizar", async () => {
    nav.qs = "busca=hospital";
    await montar();
    const topo = $("[data-cabecalho-lista]")!;
    expect(txt(topo.querySelector("h1"))).toBe("Orçamentos");
    expect(txt(topo.querySelector("[data-total-lista]"))).toBe("8");
    expect(topo.querySelector('[data-busca-lista] input[aria-label="Pesquisar orçamentos"]')).not.toBeNull();
    expect(topo.querySelector("[data-novo-orcamento]")!.getAttribute("href")).toBe("/orcamentos/novo");
    expect($("[data-atualizar-orcamentos]")).toBeNull();
    expect($("[data-chips-orcamentos]")).toBeNull(); // os chips moram no painel Filtros
    await clicar(topo.querySelector("[data-mais-acoes]"));
    expect($("[data-menu-acoes] [data-exportar-orcamentos]")!.getAttribute("href")).toBe("/api/orcamentos/exportar?busca=hospital");
  });

  it("contadores do funil compactos (só com orçamento; o Total sempre), com R$; clicar filtra sem perder a busca e vira etiqueta", async () => {
    nav.qs = "busca=hospital";
    await montar({ resumo: { ...resumo, RECUSADO: { q: 0, v: 0 } } });
    expect($$("[data-faixa] [data-contador]").map((c) => c.getAttribute("data-contador"))).toEqual(["EM_ABERTO", "APROVADO", "VENCIDO", "TOTAL"]);
    expect(txt($("[data-contador=EM_ABERTO]"))).toMatch(/^3Em aberto · R\$\s?750,00$/);
    expect($("[data-contador=EM_ABERTO]")!.getAttribute("title")).toContain("Enviados ao cliente");
    await clicar($("[data-contador=VENCIDO]"));
    expect(ultimaUrl()).toBe("/orcamentos?busca=hospital&card=VENCIDO");
    act(() => root.unmount()); caixa.remove();
    nav.qs = "busca=hospital&card=VENCIDO";
    await montar();
    expect($("[data-contador=VENCIDO]")!.getAttribute("aria-pressed")).toBe("true");
    expect(txt($('[data-etiqueta-filtro="card"]'))).toBe("Vencidos");
    await clicar($("[data-contador=VENCIDO]"));
    expect(ultimaUrl()).toBe("/orcamentos?busca=hospital");
  });

  it("Aguardando pedido: contador ao lado (quando a empresa usa) e etiqueta quando ligado", async () => {
    await montar({ resumoPedido: { quantidade: 2, total: 1500 } });
    expect(txt($("[data-contador=pedido]"))).toMatch(/^2Aguardando pedido · R\$\s?1\.500,00$/);
    await clicar($("[data-contador=pedido]"));
    expect(ultimaUrl()).toMatch(/^\/orcamentos\?pedido=/);
  });

  it("os filtros de várias escolhas no painel viram etiquetas; X tira um; Limpar filtros tira todos e os atalhos, menos a busca", async () => {
    nav.qs = "busca=hospital&situacoes=APROVADO,RECUSADO&clienteId=c2&tipo=SERVICO&inativos=1&card=TOTAL";
    await montar();
    expect($$("[data-etiqueta-filtro]").map(txt)).toEqual(["Situações: 2 escolhidos", "Cliente: Hotel", "Tipo: Serviço", "Com os cancelados", "Total do período"]);
    await clicar($('[data-tirar-etiqueta="clienteId"]'));
    expect(ultimaUrl()).toBe("/orcamentos?busca=hospital&situacoes=APROVADO%2CRECUSADO&tipo=SERVICO&inativos=1&card=TOTAL");
    await clicar($("[data-limpar-filtros]"));
    expect(ultimaUrl()).toBe("/orcamentos?busca=hospital");
    // no painel: marcar e aplicar
    act(() => root.unmount()); caixa.remove(); nav.qs = "";
    await montar();
    await clicar($("[data-abrir-filtros]"));
    await clicar($('[data-lista-chip="clienteId"] [data-opcao-chip="c1"]'));
    await clicar($("[data-aplicar-filtros]"));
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
});
