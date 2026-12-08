// @vitest-environment happy-dom
/**
 * R6 (teste de campo 05/12): a aba Previsto do Fluxo de caixa num DOM de verdade (happy-dom), dados simulados:
 *  - com a permissão de ver contas a pagar: cards "A pagar" e "Saldo previsto", a lista por semana com as contas a
 *    receber e a pagar na ordem do vencimento (a pagar pelo que falta, com o status da lista, link para a ficha) e o
 *    total das duas em cada semana; a ajuda diz o que a aba soma;
 *  - sem a permissão: o Previsto de antes (sem a pagar, sem saldo, a ajuda de antes) e nada de a pagar é buscado.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

const AGORA = new Date("2026-12-10T15:00:00.000Z"); // 10/12/2026, meio-dia em Brasília
const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const sessao = vi.hoisted(() => ({ atual: null as any }));
const banco = vi.hoisted(() => ({ aPagar: vi.fn(), receberMes: [] as any[] }));
vi.mock("next/navigation", () => ({
  redirect: (u: string) => { throw new Error(`redirect ${u}`); }, notFound: () => { throw new Error("404"); },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/financeiro/fluxo-caixa",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/modulos/pagina", () => ({ exigirModuloNaPagina: vi.fn(async () => sessao.atual) }));
vi.mock("@/lib/prisma", () => ({
  prisma: { contaReceber: { findMany: vi.fn(async (args: { select?: unknown }) => (args.select ? [] : banco.receberMes)) } },
}));
vi.mock("@/lib/financeiro/a-faturar", () => ({ itensAFaturar: vi.fn(async () => []) }));
vi.mock("@/lib/financeiro/perda-estorno-server", () => ({ perdasNoPeriodo: vi.fn(async () => ({ valor: 0, qtd: 0 })) }));
vi.mock("@/lib/pedido-cliente/server", () => ({ pedidoDosOrcamentos: vi.fn(async () => new Map()) }));
vi.mock("@/lib/financeiro/fluxo-caixa-server", () => ({ aPagarPrevistoNoPeriodo: banco.aPagar, realizadoNoPeriodo: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const entrar = (permissoes: Permissoes) => {
  sessao.atual = { user: { id: "u1", name: "Ana Souza", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};

const cr = (id: string, valor: number, status: string, venc: string, valorRecebido = 0) => ({
  id, numero: `CR-${id}`, valor, valorRecebido, valorPerda: 0, status, dataVencimento: dia(venc), cliente: { nome: "Hospital Santa Clara", nomeFantasia: null },
});
const cp = (id: string, valorTotal: number, status: string, venc: Date, saldoRestante = valorTotal) => ({
  id, numero: `CP-${id}`, descricao: "Gás refrigerante", valorTotal, saldoRestante, status, dataVencimento: venc, nome: "Refrigeração Polar",
});

let root: Root;
let caixa: HTMLDivElement;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(AGORA);
  banco.receberMes = [
    cr("r2", 400, "ATRASADO", "2026-12-03", 100),
    cr("r1", 1000, "A_RECEBER", "2026-12-05"),
    cr("r3", 500, "RECEBIDO", "2026-12-20", 500),
  ];
  const { montarAPagarPrevisto } = await import("@/lib/financeiro/fluxo-caixa");
  banco.aPagar.mockReset();
  banco.aPagar.mockImplementation(async (_e: string, periodo: { dias: { de: string; ate: string } }) => montarAPagarPrevisto([
    cp("p1", 600, "PAGO_PARCIAL", dia("2026-12-05"), 400),
    cp("p2", 250, "VENCIDO", dia("2026-12-08")),
    cp("p3", 150.5, "PENDENTE", dia("2026-12-29")),
    cp("p4", 999, "CANCELADO", dia("2026-12-06")),
    cp("p5", 70, "PENDENTE", dia("2027-01-01")),
  ], periodo.dias));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.useRealTimers(); });

async function abrir(q: Record<string, string> = { mes: "12", ano: "2026" }) {
  const { default: Fluxo } = await import("@/app/(dashboard)/financeiro/fluxo-caixa/page");
  const el = await Fluxo({ searchParams: Promise.resolve(q) });
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(el); });
  await act(async () => {});
}
const $ = (sel: string) => caixa.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...caixa.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const card = (rotulo: string) => txt($(`[data-card-fluxo="${rotulo}"] .tabular-nums`));
const ajuda = () => txt(document.body.querySelector('[role="tooltip"]'));

describe("R6: Previsto com o a pagar (quem vê contas a pagar)", () => {
  it("cards A pagar e Saldo previsto ao lado dos de sempre; o mês na regra da casa", async () => {
    entrar(permissoesTotais());
    await abrir();
    expect($$("[data-card-fluxo]").map((c) => c.getAttribute("data-card-fluxo"))).toEqual([
      "Previsto no mês", "A receber", "Recebido", "Atrasado", "A pagar", "Saldo previsto", "A faturar (orçamentos aprovados)", "Perdas do mês",
    ]);
    expect(card("A receber")).toBe("R$ 1.000,00");
    expect(card("Atrasado")).toBe("R$ 300,00");
    // 400 (falta da paga em parte) + 250 (vencida) + 150,50; cancelada e a de janeiro fora
    expect(card("A pagar")).toBe("R$ 800,50");
    // 1.000 + 300 − 800,50
    expect(card("Saldo previsto")).toBe("R$ 499,50");
    expect(banco.aPagar).toHaveBeenCalledTimes(1);
    expect(banco.aPagar.mock.calls[0][0]).toBe("e1");
    expect(banco.aPagar.mock.calls[0][1].dias).toEqual({ de: "2026-12-01", ate: "2026-12-31" });
    // dica de cada card novo
    expect($('[data-card-fluxo="A pagar"] button')?.getAttribute("aria-label")).toContain("A pagar");
  });

  it("lista por semana com as duas: ordem do vencimento, total de receber e de pagar por semana", async () => {
    entrar(permissoesTotais());
    await abrir();
    const total = (n: number, attr = "data-total-semana") => txt($(`[${attr}="${n}"]`));
    expect([1, 2, 3, 5].map((n) => [total(n), total(n, "data-total-semana-pagar")])).toEqual([
      ["R$ 1.400,00", "R$ 400,00"],
      ["R$ 0,00", "R$ 250,00"],
      ["R$ 500,00", "R$ 0,00"],
      ["R$ 0,00", "R$ 150,50"],
    ]);
    expect($('[data-total-semana="4"]')).toBeNull();
    // a soma das semanas de pagar = o card
    const soma = $$("[data-total-semana-pagar]").reduce((s, e) => s + Number(txt(e).replace(/[^\d,]/g, "").replace(",", ".")), 0);
    expect(soma).toBeCloseTo(800.5, 2);

    // semana 1: 03/12 (receber), 05/12 receber antes do pagar do mesmo dia
    const semana1 = $('[data-total-semana="1"]')!.closest("div.flex")!.parentElement!.parentElement!;
    const linhas = [...semana1.querySelectorAll(".divide-y > *")].map((l) => txt(l));
    expect(linhas).toHaveLength(3);
    expect(linhas[0]).toContain("CR-r2");
    expect(linhas[1]).toContain("CR-r1");
    expect(linhas[2]).toContain("CP-p1");

    // a paga em parte: pelo que falta, com o total, o status da lista e o link da ficha
    const p1 = $('[data-previsto-pagar="p1"]')!;
    expect(p1.tagName).toBe("A");
    expect(p1.getAttribute("href")).toBe("/financeiro/contas-pagar/p1");
    expect(p1.getAttribute("data-valor")).toBe("400");
    expect([...p1.querySelectorAll("p, span")].filter((e) => !e.querySelector("span")).map(txt)).toEqual([
      "Refrigeração Polar", "A pagar · CP-p1 · venc. 05/12/2026 · total R$ 600,00", "Vencido 5 dias", "− R$ 400,00",
    ]);
    // a vencida e a em dia: o mesmo rótulo e a mesma cor da lista de contas a pagar
    const p2 = $('[data-previsto-pagar="p2"] [data-status-pagar]')!;
    expect(txt(p2)).toBe("Vencido 2 dias");
    expect(p2.className).toContain("bg-atrasado-claro");
    expect(txt($('[data-previsto-pagar="p3"] [data-status-pagar]'))).toBe("A vencer");
    expect(txt($('[data-previsto-pagar="p3"]'))).not.toContain("total");
    // cancelada e a do mês seguinte não aparecem
    expect($('[data-previsto-pagar="p4"]')).toBeNull();
    expect($('[data-previsto-pagar="p5"]')).toBeNull();
  });

  it("a ajuda diz o que a aba soma (a receber e a pagar, saldo previsto)", async () => {
    entrar(permissoesTotais());
    await abrir();
    expect(ajuda()).toBe("Contas a receber e a pagar do mês escolhido, pela data de vencimento. Previsto no mês: o valor das contas a receber, sem as perdas e sem o saldo renegociado. Recebido: o que já entrou dessas contas, em qualquer data. A pagar: o que falta pagar das contas em aberto, inclusive as pagas em parte. Canceladas ficam fora. Saldo previsto: A receber, Atrasado e A faturar menos A pagar. O dinheiro que entrou e saiu no mês fica na aba Realizado.");
  });
});

describe("R6: sem a permissão de ver contas a pagar", () => {
  it("o Previsto de antes: sem a pagar, sem saldo, a ajuda de antes, e o a pagar nem é buscado", async () => {
    entrar(montarPermissoes({ financeiro: ["fluxoCaixa"] }));
    await abrir();
    expect(banco.aPagar).not.toHaveBeenCalled();
    expect($$("[data-card-fluxo]").map((c) => c.getAttribute("data-card-fluxo"))).toEqual([
      "Previsto no mês", "A receber", "Recebido", "Atrasado", "A faturar (orçamentos aprovados)", "Perdas do mês",
    ]);
    expect($("[data-previsto-pagar]")).toBeNull();
    expect($("[data-total-semana-pagar]")).toBeNull();
    expect(txt($('[data-total-semana="1"]'))).toBe("R$ 1.400,00");
    expect($('[data-total-semana="2"]')).toBeNull();
    expect(ajuda()).toBe("Contas a receber do mês escolhido, pela data de vencimento. Previsto no mês: o valor das contas, sem as perdas e sem o saldo renegociado. Recebido: o que já entrou dessas contas, em qualquer data. O dinheiro que entrou e saiu no mês fica na aba Realizado.");
  });
});
