// @vitest-environment happy-dom
/**
 * Varredura 16/12 do Financeiro, Painel financeiro (docs/varredura-16-12/financeiro.md, itens 6, 7, 8 e 2.6):
 *  - 6: a regra única do card de cada conta a receber em aberto (a previsão que vence hoje em "Vencem hoje"; cada
 *    conta em aberto num card só), a mesma na faixa, nos totais da seleção e no where da lista;
 *  - 7 e 8: os links do painel abrem o filtro pelo qual o número foi contado;
 *  - 2.6: os meses e dias dos gráficos (Painel, Fluxo diário e mensal) são links, não botões que não fazem nada.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { cardEmAbertoReceber, CARDS_EM_ABERTO } from "@/lib/financeiro-status";
import { totaisReceber } from "@/lib/listagem/totais-selecao";
import { condCardPeriodoPagar, condCardPeriodoReceber } from "@/lib/listas/filtros";
import { filtrosPainel, linksPainel } from "@/lib/financeiro/painel-links";
import { hrefMesDoGrafico } from "@/lib/financeiro/grafico-meses";
import type { DiaFluxo } from "@/lib/financeiro/fluxo-diario";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/financeiro", useSearchParams: () => new URLSearchParams() }));

/** "Agora": 16/12/2026, meio-dia em Brasília */
const AGORA = new Date("2026-12-16T15:00:00.000Z");
const D = (d: string) => `${d}T00:00:00.000Z`;

describe("item 6: o card de cada conta a receber em aberto (regra única)", () => {
  it("a previsão que vence hoje vai para Vencem hoje; a de outro dia (ou sem data) fica em A vencer", () => {
    expect(cardEmAbertoReceber("PREVISTO", D("2026-12-16"), AGORA)).toBe("VENCE_HOJE");
    expect(cardEmAbertoReceber("PREVISTO", D("2026-12-20"), AGORA)).toBe("A_VENCER");
    // previsão de contrato não é cobrança vencida (C6/F5)
    expect(cardEmAbertoReceber("PREVISTO", D("2026-12-01"), AGORA)).toBe("A_VENCER");
    expect(cardEmAbertoReceber("PREVISTO", null, AGORA)).toBe("A_VENCER");
  });

  it("a liberada pelo vencimento; a atrasada sempre em Vencidos; quitada, perdida, cancelada e renegociada fora", () => {
    expect(cardEmAbertoReceber("A_RECEBER", D("2026-12-15"), AGORA)).toBe("VENCIDO");
    expect(cardEmAbertoReceber("A_RECEBER", D("2026-12-16"), AGORA)).toBe("VENCE_HOJE");
    expect(cardEmAbertoReceber("A_RECEBER", D("2026-12-17"), AGORA)).toBe("A_VENCER");
    expect(cardEmAbertoReceber("A_RECEBER", null, AGORA)).toBe("A_VENCER");
    expect(cardEmAbertoReceber("ATRASADO", D("2026-12-01"), AGORA)).toBe("VENCIDO");
    expect(cardEmAbertoReceber("ATRASADO", null, AGORA)).toBe("VENCIDO");
    for (const s of ["RECEBIDO", "PERDA", "CANCELADO", "RENEGOCIADO", "PARCELADO"]) expect(cardEmAbertoReceber(s, D("2026-12-16"), AGORA)).toBeNull();
    // vence hoje até a meia-noite de Brasília (às 23h30 de Brasília já é 17/12 em UTC)
    expect(cardEmAbertoReceber("PREVISTO", D("2026-12-16"), new Date("2026-12-17T02:30:00.000Z"))).toBe("VENCE_HOJE");
  });

  it("os totais da seleção usam a mesma regra: a previsão de hoje soma em Vencem hoje; cada aberta num card só", () => {
    const contas = [
      { status: "PREVISTO", dataVencimento: D("2026-12-16"), valor: 380 },
      { status: "PREVISTO", dataVencimento: D("2026-12-28"), valor: 100 },
      { status: "A_RECEBER", dataVencimento: D("2026-12-16"), valor: 50 },
      { status: "A_RECEBER", dataVencimento: D("2026-12-10"), valor: 20 },
      { status: "ATRASADO", dataVencimento: D("2026-12-02"), valor: 10 },
      { status: "RECEBIDO", dataVencimento: D("2026-12-04"), valor: 1000 },
    ];
    const t = totaisReceber(contas, AGORA);
    expect([t.VENCE_HOJE.q, t.VENCE_HOJE.v]).toEqual([2, 430]);
    expect([t.A_VENCER.q, t.A_VENCER.v]).toEqual([1, 100]);
    expect([t.VENCIDO.q, t.VENCIDO.v]).toEqual([2, 30]);
    // os cards somam as linhas (sem cancelada, renegociada nem parcelada)
    expect(t.VENCIDO.q + t.VENCE_HOJE.q + t.A_VENCER.q + t.RECEBIDO.q + t.PERDA.q).toBe(contas.length);
  });

  it("no banco: Vencem hoje inclui a previsão; A vencer a deixa de fora no dia; Em aberto é a soma dos três", () => {
    const hoje = new Date(D("2026-12-16")), amanha = new Date(D("2026-12-17"));
    expect(condCardPeriodoReceber("VENCE_HOJE", AGORA)).toEqual({ status: { in: ["PREVISTO", "A_RECEBER"] }, dataVencimento: { gte: hoje, lt: amanha } });
    expect(JSON.stringify(condCardPeriodoReceber("A_VENCER", AGORA))).toContain('"status":"PREVISTO","OR":[{"dataVencimento":null}');
    expect(condCardPeriodoReceber("EM_ABERTO", AGORA)).toEqual({ status: { in: ["PREVISTO", "A_RECEBER", "ATRASADO"] } });
    expect(condCardPeriodoPagar("EM_ABERTO", AGORA)).toEqual({ status: { in: ["PENDENTE", "PAGO_PARCIAL", "VENCIDO"] } });
    expect([...CARDS_EM_ABERTO]).toEqual(["VENCIDO", "VENCE_HOJE", "A_VENCER"]);
  });
});

describe("itens 7 e 8: os links do painel", () => {
  it("cada número abre o filtro pelo qual foi contado", () => {
    expect(linksPainel(AGORA)).toEqual({
      aReceberMes: "/financeiro/contas-receber?card=EM_ABERTO",
      recebidoMes: "/financeiro/contas-receber?periodo=todos&recDe=2026-12-01&recAte=2026-12-31",
      vencidoReceber: "/financeiro/contas-receber?card=VENCIDO&periodo=todos",
      aPagarMes: "/financeiro/contas-pagar?card=EM_ABERTO",
      vencidoPagar: "/financeiro/contas-pagar?card=VENCIDO&periodo=todos",
      vencemHojeReceber: "/financeiro/contas-receber?card=VENCE_HOJE",
      vencemHojePagar: "/financeiro/contas-pagar?card=VENCE_HOJE",
    });
  });

  it("o recebido do mês vai do dia 1 ao último dia do mês de Brasília", () => {
    expect(filtrosPainel(new Date("2027-02-10T15:00:00.000Z")).recebidoMes).toEqual({ periodo: "todos", recDe: "2027-02-01", recAte: "2027-02-28" });
    // 31/12 às 22h em Brasília (já 01/01 em UTC) ainda é dezembro
    expect(filtrosPainel(new Date("2027-01-01T01:00:00.000Z")).recebidoMes).toEqual({ periodo: "todos", recDe: "2026-12-01", recAte: "2026-12-31" });
  });
});

/* ───────── 2.6: os gráficos ───────── */

let caixa: HTMLDivElement; let root: Root;
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; });
async function montar(el: ReturnType<typeof createElement>) {
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(el); });
}
const $ = (sel: string) => document.body.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)] as HTMLElement[];

const MESES = [
  { mes: "nov", ref: "2026-11", entradas: 5000, saidas: 3000 },
  { mes: "dez", ref: "2026-12", entradas: 8000, saidas: 2000 },
];

describe("item 2.6: os meses e dias dos gráficos levam a algum lugar (ou não são botões)", () => {
  it("hrefMesDoGrafico: o fluxo diário do mês; sem o mês AAAA-MM, nada", () => {
    expect(hrefMesDoGrafico("2026-12")).toBe("/financeiro/fluxo-caixa?mes=2026-12");
    expect(hrefMesDoGrafico("dez")).toBeNull();
    expect(hrefMesDoGrafico("2026-13")).toBeNull();
  });

  it("Painel, com o fluxo de caixa liberado: o mês e as barras abrem o fluxo diário do mês; o foco mostra o detalhe", async () => {
    const { GraficoEntradasSaidas } = await import("@/components/financeiro/grafico-entradas-saidas");
    await montar(createElement(GraficoEntradasSaidas, { meses: MESES, abrirMes: true }));
    // o único botão é a ⓘ do título
    expect($$("[data-grafico-financeiro] button").map((b) => b.getAttribute("aria-label"))).toEqual(["Ajuda: Entradas × Saídas"]);
    const alvos = $$("[data-mes-alvo]");
    expect(alvos.map((a) => [a.tagName, a.getAttribute("href")])).toEqual([["A", "/financeiro/fluxo-caixa?mes=2026-11"], ["A", "/financeiro/fluxo-caixa?mes=2026-12"]]);
    expect(alvos[1].getAttribute("aria-label")).toMatch(/^Dezembro de 2026: entradas .*\. Abrir o fluxo de caixa do mês$/);
    // as barras abrem o mesmo, fora da ordem do Tab
    const barras = $$("a[data-mes]");
    expect(barras.map((b) => [b.getAttribute("href"), b.getAttribute("tabindex")])).toEqual([["/financeiro/fluxo-caixa?mes=2026-11", "-1"], ["/financeiro/fluxo-caixa?mes=2026-12", "-1"]]);
    await act(async () => { alvos[1].focus(); });
    expect($('[data-detalhe-mes="2026-12"]')).not.toBeNull();
  });

  it("Painel, sem o fluxo de caixa: o mês não é botão nem link nem recebe foco; o mouse ainda mostra o detalhe", async () => {
    const { GraficoEntradasSaidas } = await import("@/components/financeiro/grafico-entradas-saidas");
    await montar(createElement(GraficoEntradasSaidas, { meses: MESES }));
    // nada clicável além da ⓘ do título e do "Ver em tabela"
    const alvos = "button:not([aria-label^='Ajuda']), a, [tabindex], [role=button]";
    expect($$(alvos.split(", ").map((s) => `[data-grafico-financeiro] ${s}`).join(", "))).toHaveLength(0);
    for (const el of $$("[data-mes-alvo]")) expect(el.className).not.toContain("cursor-pointer");
    await act(async () => { $('[data-mes-alvo="2026-11"]')!.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); });
    expect($('[data-detalhe-mes="2026-11"]')).not.toBeNull();
  });

  const dia = (n: number): DiaFluxo => ({
    dia: `2026-12-${String(n).padStart(2, "0")}`, recebimentos: n === 2 ? 300 : 0, pagamentos: 0, transferenciasEntrada: 0, transferenciasSaida: 0,
    saldoFinal: 1000, movimentos: n === 2 ? 1 : 0, ehHoje: n === 3, futuro: n > 3,
  });

  it("Fluxo diário: cada dia abre o extrato do dia com o filtro de conta (como a linha da tabela)", async () => {
    const { GraficoFluxoDiario } = await import("@/components/financeiro/grafico-fluxo-diario");
    await montar(createElement(GraficoFluxoDiario, { dias: [1, 2, 3].map(dia), contasParam: "inter" }));
    expect($$("[data-grafico-fluxo-diario] button")).toHaveLength(0);
    expect($$("[data-dia-grafico]").map((a) => [a.tagName, a.getAttribute("href")])).toEqual([1, 2, 3].map((n) =>
      ["A", `/financeiro/extrato?periodo=hoje&ref=2026-12-0${n}&contas=inter`]));
    expect($('[data-dia-grafico="2026-12-02"]')!.getAttribute("aria-label")).toMatch(/recebimentos R\$\s300,00.*\. Abrir o extrato do dia$/);
  });

  it("Fluxo mensal: cada mês abre o fluxo diário do mês com o filtro de conta", async () => {
    const { GraficoFluxoMensal } = await import("@/components/financeiro/grafico-fluxo-mensal");
    const par = (v: number) => ({ previsto: v, realizado: v });
    const mes = (m: string) => ({ mes: m, recebimentos: par(100), pagamentos: par(50), saldoFinal: par(50), recebimentosPorCategoria: {}, pagamentosPorCategoria: {} }) as any;
    await montar(createElement(GraficoFluxoMensal, { meses: [mes("2026-01"), mes("2026-02")], ver: "ambos", contasParam: "inter" }));
    expect($$("[data-grafico-fluxo-mensal] button")).toHaveLength(0);
    expect($$("[data-mes-grafico]").map((a) => [a.tagName, a.getAttribute("href")])).toEqual([
      ["A", "/financeiro/fluxo-caixa?mes=2026-01&contas=inter"], ["A", "/financeiro/fluxo-caixa?mes=2026-02&contas=inter"],
    ]);
  });

  it("a faixa de Contas a receber/pagar marca os três cards do Em aberto", async () => {
    const { FaixaResumo } = await import("@/components/listagem/faixa-resumo");
    const itens = ["VENCIDO", "VENCE_HOJE", "A_VENCER", "RECEBIDO", "TOTAL"].map((id) => ({ id, rotulo: id, v: 1, q: 1, cor: "text-ink" }));
    await montar(createElement(FaixaResumo, { itens, ativo: CARDS_EM_ABERTO, onEscolher: () => {}, unidade: ["conta", "contas"] }));
    expect($$("[data-card][aria-pressed=true]").map((b) => b.getAttribute("data-card"))).toEqual(["VENCIDO", "VENCE_HOJE", "A_VENCER"]);
  });
});
