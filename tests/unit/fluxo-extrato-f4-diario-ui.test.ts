// @vitest-environment happy-dom
/**
 * Fluxo e extrato, F4: o fluxo de caixa diário num DOM de verdade (happy-dom).
 *  - a tabela tem um dia por linha, nas colunas do Conta Azul; cada dia abre o extrato daquele dia com o filtro de
 *    conta; hoje em negrito; depois de hoje, em cinza;
 *  - os totais do rodapé e o saldo final;
 *  - o gráfico: passar o mouse num dia mostra os cinco números;
 *  - no celular, os dias sem movimento ficam numa linha só;
 *  - mês sem movimento: a frase e o Nova ▾;
 *  - trocar o mês ou a conta vai para a URL.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { DiaFluxo } from "@/lib/financeiro/fluxo-diario";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/financeiro/fluxo-caixa", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/avisos", () => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));

let caixa: HTMLDivElement; let root: Root;
beforeEach(() => {
  nav.push.mockClear();
  (globalThis as any).fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ valor: null }) }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; });

async function montar(props: Record<string, unknown>) {
  const { FluxoDiarioView } = await import("@/components/financeiro/fluxo-diario-view");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(FluxoDiarioView, props as any)); });
  await act(async () => {});
}
const $ = <T extends Element = HTMLElement>(sel: string) => document.body.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

const dia = (n: number, v: Partial<DiaFluxo> = {}): DiaFluxo => {
  const iso = `2026-12-${String(n).padStart(2, "0")}`;
  return { dia: iso, recebimentos: 0, pagamentos: 0, transferenciasEntrada: 0, transferenciasSaida: 0, saldoFinal: 1000, movimentos: 0, ehHoje: n === 10, futuro: n > 10, ...v };
};
const DIAS = Array.from({ length: 31 }, (_, i) => i + 1).map((n) =>
  n === 2 ? dia(n, { recebimentos: 300, saldoFinal: 1300, movimentos: 1 })
  : n === 3 ? dia(n, { pagamentos: 120, saldoFinal: 1180, movimentos: 1 })
  : n === 9 ? dia(n, { transferenciasEntrada: 200, transferenciasSaida: 200, saldoFinal: 1180, movimentos: 2 })
  : n === 20 ? dia(n, { recebimentos: 900, saldoFinal: 2080, movimentos: 1 })
  : dia(n, { saldoFinal: n < 2 ? 1000 : n < 3 ? 1300 : n < 20 ? 1180 : 2080 }));
const base = {
  mes: "2026-12",
  periodo: { tipo: "mes", mes: "2026-12", de: null, ate: null, ref: null, dias: { de: "2026-12-01", ate: "2026-12-31" }, rotulo: "Dezembro de 2026" },
  dias: DIAS, totais: { recebimentos: 1200, pagamentos: 120, transferenciasEntrada: 200, transferenciasSaida: 200 },
  saldoAnterior: 1000, saldoInicial: 0, saldoFinal: 2080, vazio: false,
  contas: [{ id: "inter", nome: "Inter PJ" }, { id: "itau", nome: "Itaú" }], escolhidas: ["inter"], contasParam: "inter",
  podeReceber: true, contasTransferencia: [], hoje: "2026-12-10",
};

describe("F4: a tela do fluxo diário", () => {
  it("um dia por linha; o dia abre o extrato daquele dia com a conta; hoje em negrito; depois de hoje, em cinza", async () => {
    await montar(base);
    const linhas = $$("[data-dia-fluxo]");
    expect(linhas).toHaveLength(31);
    const d2 = $("tr[data-dia-fluxo='2026-12-02']") ?? $("[data-dia-fluxo='2026-12-02']");
    expect(txt(d2!.querySelector("[data-coluna='recebimentos']"))).toBe("300,00");
    expect(txt($("[data-dia-fluxo='2026-12-03'] [data-coluna='pagamentos']"))).toBe("-120,00");
    expect(txt($("[data-dia-fluxo='2026-12-09'] [data-coluna='transferenciasEntrada']"))).toBe("200,00");
    expect(txt($("[data-dia-fluxo='2026-12-09'] [data-coluna='transferenciasSaida']"))).toBe("-200,00");
    // A linha inteira abre o dia no extrato (TabelaPro); no celular, o cartão é um link
    expect(d2!.closest("tr")!.getAttribute("data-abrir")).toBe("/financeiro/extrato?periodo=hoje&ref=2026-12-02&contas=inter");
    expect($("[data-cartao-dia='2026-12-02'] a")!.getAttribute("href")).toBe("/financeiro/extrato?periodo=hoje&ref=2026-12-02&contas=inter");
    expect($("[data-dia-fluxo='2026-12-10']")!.hasAttribute("data-hoje")).toBe(true);
    expect($("[data-dia-fluxo='2026-12-20']")!.hasAttribute("data-futuro")).toBe(true);
    expect($("[data-dia-fluxo='2026-12-20'] [data-saldo-dia]")!.className).toContain("text-ink-subtle");
  });

  it("o rodapé: saldo do mês anterior, as quatro colunas (saídas com sinal) e o saldo final", async () => {
    await montar(base);
    expect(txt($("[data-saldo-anterior]"))).toMatch(/R\$\s1\.000,00/);
    expect(txt($("[data-total='recebimentos']"))).toMatch(/R\$\s1\.200,00/);
    expect(txt($("[data-total='pagamentos']"))).toMatch(/-R\$\s120,00/);
    expect(txt($("[data-saldo-final]"))).toMatch(/R\$\s2\.080,00/);
    expect($("[data-saldo-inicial]")).toBeNull();
  });

  it("a conta que começa no mês: o rodapé mostra o saldo inicial, para a soma fechar", async () => {
    await montar({ ...base, saldoAnterior: 0, saldoInicial: 1000 });
    expect(txt($("[data-saldo-inicial]"))).toMatch(/R\$\s1\.000,00/);
  });

  it("o gráfico: legenda das cinco séries; o mouse num dia mostra os cinco números", async () => {
    await montar(base);
    expect(txt($("[data-grafico-fluxo-diario] [data-legenda]"))).toBe("Recebimentos Pagamentos Transferências de entrada Transferências de saída Saldo");
    // Como no Conta Azul (auditoria, linhas 693 a 695): a legenda embaixo, no meio; "01 dez"; um ponto do saldo por dia
    expect($("[data-grafico-fluxo-diario]")!.lastElementChild!.matches("[data-legenda].justify-center")).toBe(true);
    expect(document.querySelectorAll("[data-ponto-saldo]").length).toBe(document.querySelectorAll("[data-dia-grafico]").length);
    expect(txt($("[data-grafico-fluxo-diario]"))).toMatch(/\d{2} dez/);
    expect($("[data-linha-saldo]")).not.toBeNull();
    await act(async () => { $("[data-dia-grafico='2026-12-09']")!.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); });
    const det = $("[data-detalhe-dia='2026-12-09']");
    expect(det).not.toBeNull();
    expect(txt(det)).toMatch(/Transferências de entrada\s?R\$\s200,00/);
    expect(txt(det)).toMatch(/Saldo final\s?R\$\s1\.180,00/);
    expect($("[data-dia-grafico='2026-12-20']")!.getAttribute("aria-label")).toMatch(/recebimentos R\$\s900,00/);
  });

  it("no celular, os dias sem movimento ficam numa linha só; hoje sempre aparece", async () => {
    await montar(base);
    const vazios = $$("[data-dias-sem-movimento]").map(txt);
    expect(vazios[0]).toMatch(/^01\/12\/2026 · sem movimento/);
    expect(vazios).toContain(vazios.find((v) => v.startsWith("04/12/2026 a 08/12/2026")));
    expect($$("[data-cartao-dia]").map((c) => c.getAttribute("data-cartao-dia"))).toEqual(["2026-12-02", "2026-12-03", "2026-12-09", "2026-12-10", "2026-12-20"]);
  });

  it("mês sem movimento: a frase e o Nova ▾, com o gráfico e a tabela na tela (o saldo de cada dia)", async () => {
    await montar({ ...base, vazio: true });
    expect(txt($("[data-fluxo-vazio]"))).toContain("Nenhuma movimentação em dezembro de 2026.");
    expect($("[data-fluxo-vazio] [data-nova='menu']")).not.toBeNull();
    expect($("[data-grafico-fluxo-diario]")).not.toBeNull();
    expect($$("[data-dia-fluxo]")).toHaveLength(base.dias.length);
    expect(txt($("[data-dia-fluxo='2026-12-01'] [data-coluna='recebimentos']"))).toBe("0,00");
  });

  it("Exportar ▾ com PDF, Excel e CSV, do mês e da conta da tela", async () => {
    await montar(base);
    await act(async () => { ($("[data-exportar-relatorio]") as HTMLElement).click(); });
    for (const f of ["pdf", "xlsx", "csv"]) expect($(`[data-exportar='${f}']`)?.getAttribute("href")).toBe(`/api/financeiro/fluxo-caixa/exportar?mes=2026-12&contas=inter&formato=${f}`);
  });
});

describe("02/01: a barra do fluxo numa linha", () => {
  it("o mês, Diário e Mensal e a conta ficam na mesma barra; o rótulo do mês continua para o leitor de tela", async () => {
    const { ROTULOS_DA_BARRA } = await import("@/components/financeiro/alternar-visao-fluxo");
    await montar(base);
    const rotulo = $("[data-periodo-rotulo-tela]")!;
    expect(txt(rotulo)).not.toBe("");
    const barra = rotulo.closest(`[class*="data-seletor-contas"]`)!;
    expect(barra.querySelector("[data-seletor-contas]")).toBeTruthy();
    expect(txt(barra)).toContain("Diário");
    expect(txt(barra)).toContain("Mensal");
    expect(ROTULOS_DA_BARRA).toContain("[&_[data-periodo-rotulo-tela]]:sr-only");
  });
});
