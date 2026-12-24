// @vitest-environment happy-dom
/**
 * Relatórios, item 4 (21/12) — Análise de pagamentos e recebimentos: as regras puras (a baixa vira parcela, juros,
 * multa, desconto, tarifa e líquido; o filtro de conta; o total de cada conta; a tabela do Exportar) e a tela num DOM
 * de verdade (os cartões, o lado, a conta, as duas tabelas).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  arquivoBaixas, baixaDePagamento, baixaDeRecebimento, colunasBaixas, hrefBaixas, ladoBaixasDaUrl, montarBaixas, tabelaBaixas,
  type BaixaAnalise,
} from "@/lib/financeiro/baixas";
import { dinheiroDoRecebimento } from "@/lib/financeiro/boleto-situacao";
import { blocosDeColunas, blocosPorLargura, largurasPdf } from "@/lib/relatorios/tabela-exportar";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/financeiro/relatorios/baixas", useSearchParams: () => new URLSearchParams("mes=2026-11") }));

const b = (id: string, dia: string, conta: string | null, v: Partial<BaixaAnalise> = {}): BaixaAnalise => ({
  id, dia, contaBancariaId: conta, contaNome: conta ? `Conta ${conta}` : "Sem conta informada", nome: `Cliente ${id}`, descricao: `Parcela ${id}`,
  forma: "PIX", principal: 100, juros: 0, multa: 0, desconto: 0, tarifa: 0, liquido: 100, href: `/x/${id}`, ...v,
});
const BAIXAS = [
  b("c", "2026-11-20", "B", { principal: 200, desconto: 10, liquido: 190 }),
  b("a", "2026-11-05", "A", { principal: 1000, juros: 12, multa: 20, tarifa: 2.5, liquido: 1029.5 }),
  b("s", "2026-11-01", null, { principal: 0.1, liquido: 0.1 }),
  b("t", "2026-11-01", null, { principal: 0.2, liquido: 0.2 }),
];

describe("as regras", () => {
  it("o recebimento: juros e multa a mais, desconto e tarifa a menos; o mesmo dinheiro do fluxo de caixa", () => {
    const r = { valor: 1000, jurosMulta: 32, multa: 20, desconto: 5, tarifa: 2.5 };
    expect(baixaDeRecebimento(r)).toEqual({ principal: 1000, juros: 12, multa: 20, desconto: 5, tarifa: 2.5, liquido: 1024.5 });
    expect(baixaDeRecebimento(r).liquido).toBe(dinheiroDoRecebimento(r));
    expect(baixaDeRecebimento({ valor: "300.00" })).toEqual({ principal: 300, juros: 0, multa: 0, desconto: 0, tarifa: 0, liquido: 300 });
  });

  it("o pagamento: o valor é o que saiu; a parcela quitada tira os juros e a multa e devolve o desconto", () => {
    expect(baixaDePagamento({ valor: 824, jurosMulta: 24, multa: 16 })).toEqual({ principal: 800, juros: 8, multa: 16, desconto: 0, tarifa: 0, liquido: 824 });
    expect(baixaDePagamento({ valor: 760, jurosMulta: null, desconto: 40 })).toMatchObject({ principal: 800, liquido: 760 });
  });

  it("pela data e pelo nome; o total sem erro de centavos; cada conta e Sem conta no fim; o filtro de conta", () => {
    const a = montarBaixas({ baixas: BAIXAS, lado: "receber" });
    expect(a.linhas.map((l) => l.id)).toEqual(["s", "t", "a", "c"]);
    expect(a.total).toEqual({ quantidade: 4, principal: 1200.3, juros: 12, multa: 20, desconto: 10, tarifa: 2.5, liquido: 1219.8 });
    expect(a.porConta.map((c) => [c.nome, c.valores.quantidade, c.valores.liquido])).toEqual([["Conta A", 1, 1029.5], ["Conta B", 1, 190], ["Sem conta informada", 2, 0.3]]);
    expect(montarBaixas({ baixas: BAIXAS, lado: "receber", conta: "B" }).linhas.map((l) => l.id)).toEqual(["c"]);
    expect(montarBaixas({ baixas: BAIXAS, lado: "receber", conta: "sem" }).total.liquido).toBe(0.3);
  });

  it("o lado pela permissão; o endereço; o arquivo; as colunas (o pagar sem tarifa)", () => {
    expect(ladoBaixasDaUrl(null, ["receber", "pagar"])).toBe("receber");
    expect(ladoBaixasDaUrl("pagar", ["receber", "pagar"])).toBe("pagar");
    expect(ladoBaixasDaUrl("receber", ["pagar"])).toBe("pagar");
    expect(hrefBaixas({ lado: "pagar", conta: "sem", mes: "2026-11" })).toBe("/financeiro/relatorios/baixas?lado=pagar&conta=sem&mes=2026-11");
    expect(hrefBaixas({ mes: "2026-11" }, "pdf")).toBe("/api/financeiro/relatorios/baixas?formato=pdf&mes=2026-11");
    expect(arquivoBaixas("receber", null, "2026-11")).toBe("recebimentos-2026-11");
    expect(arquivoBaixas("pagar", { de: "2026-01-01", ate: "2026-03-31" })).toBe("pagamentos-2026-01-01-a-2026-03-31");
    expect(colunasBaixas("receber").map((c) => c.titulo)).toEqual(["Valor da parcela", "Juros", "Multa", "Desconto", "Tarifa", "Recebido"]);
    expect(colunasBaixas("pagar").map((c) => c.titulo)).toEqual(["Valor da parcela", "Juros", "Multa", "Desconto", "Pago"]);
  });

  it("a tabela do Exportar: por conta e as baixas, com o total; vazio com a frase", () => {
    const t = tabelaBaixas(montarBaixas({ baixas: BAIXAS, lado: "receber" }), { rotuloPeriodo: "novembro de 2026", arquivo: "recebimentos-2026-11", nomeConta: null });
    expect(t.titulo).toBe("Análise de recebimentos");
    expect(t.filtros).toEqual(["Período: novembro de 2026", "Período por: Baixa"]);
    expect(t.secoes[0].linhas.at(-1)).toEqual({ celulas: ["Total", 4, 1200.3, 32, 10, 2.5, 1219.8], estilo: "total" });
    expect(t.secoes[1].colunas.map((c) => c.titulo)).toEqual(["Data da baixa", "Cliente", "Descrição", "Categoria", "Centro de custo", "Conta e forma", "Valor da parcela", "Juros e multa", "Desconto", "Tarifa", "Recebido"]);
    expect(t.secoes[1].linhas[2].celulas).toEqual(["05/11/2026", "Cliente a", "Parcela a", "", "", "Conta A, PIX", 1000, 32, 0, 2.5, 1029.5]);
    // No PDF deitado (758 pt úteis), cada tabela cabe num bloco só; a tabela só de números quebra como antes
    for (const sec of t.secoes) expect(blocosPorLargura(largurasPdf(sec.colunas), 758, sec.larguraPrimeiraPdf ?? 170)).toHaveLength(1);
    expect(blocosPorLargura(Array(19).fill(74), 758)).toEqual(blocosDeColunas(20, 758));
    const v = tabelaBaixas(montarBaixas({ baixas: [], lado: "pagar" }), { rotuloPeriodo: "x", arquivo: "y", nomeConta: "Caixa" });
    expect(v.filtros).toContain("Conta: Caixa");
    expect(v.secoes.map((s) => [s.linhas.length, s.vazio])).toEqual([[0, "Nenhum pagamento neste período."], [0, "Nenhum pagamento neste período."]]);
  });
});

describe("a tela", () => {
  let caixa: HTMLDivElement; let root: Root;
  beforeEach(() => { nav.push.mockClear(); });
  afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; });
  const $ = (sel: string) => document.body.querySelector(sel) as HTMLElement | null;
  const $$ = (sel: string) => [...document.body.querySelectorAll(sel)];
  const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
  const periodo = { tipo: "mes", mes: "2026-11", de: null, ate: null, rotulo: "novembro de 2026" } as any;
  async function montar(lado: "receber" | "pagar", baixas: BaixaAnalise[], lados: ("receber" | "pagar")[] = ["receber", "pagar"]) {
    const { BaixasView } = await import("@/components/financeiro/baixas-view");
    const a = montarBaixas({ baixas, lado });
    caixa = document.createElement("div");
    document.body.appendChild(caixa);
    root = createRoot(caixa);
    await act(async () => {
      root.render(createElement(BaixasView, { periodo, lado, lados, conta: null, contas: [{ id: "A", nome: "Conta A" }, { id: "sem", nome: "Sem conta informada" }], linhas: a.linhas, total: a.total, porConta: a.porConta }));
    });
  }

  it("os cartões, o total de cada conta e as baixas com o link da conta", async () => {
    await montar("receber", BAIXAS);
    expect(txt($("h1"))).toBe("Análise de recebimentos");
    expect($$("[data-total-baixas]").map((c) => [...c.querySelectorAll("p")].map(txt).join(" | "))).toEqual([
      "Valor das parcelas | 1.200,30 | 4 baixas", "Juros e multa | 32,00", "Descontos e tarifas | 12,50", "Recebido | 1.219,80",
    ]);
    expect($$("[data-conta-baixas]").map((e) => e.getAttribute("data-conta-baixas"))).toEqual(["A", "B", "sem", "total"]);
    expect([...$('[data-baixa="a"]')!.children].map(txt)).toEqual(["05/11/2026", "Cliente aParcela a", "–", "–", "Conta A", "PIX", "1.000,00", "12,00", "20,00", "0,00", "2,50", "1.029,50"]);
    expect($('[data-baixa="a"] [data-abrir-baixa]')?.getAttribute("href")).toBe("/x/a");
    expect(txt($('[data-baixa="total"]'))).toContain("4 baixas");
  });

  it("o lado e a conta vão para a URL; o pagar sem tarifa; só o lado permitido; vazio", async () => {
    await montar("pagar", [b("p", "2026-11-12", "A", { principal: 800, juros: 8, multa: 16, liquido: 824 })]);
    expect($$("[data-tabela-baixas] thead th").map(txt)).toEqual(["Data", "Fornecedor e descrição", "Categoria", "Centro de custo", "Conta", "Forma", "Valor da parcela", "Juros", "Multa", "Desconto", "Pago"]);
    await act(async () => { $('[data-lado="receber"]')!.click(); });
    expect(nav.push).toHaveBeenLastCalledWith("/financeiro/relatorios/baixas?mes=2026-11&lado=receber");
    await act(async () => {
      const s = $("[data-filtro-conta]") as HTMLSelectElement;
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(s, "sem");
      s.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(nav.push).toHaveBeenLastCalledWith("/financeiro/relatorios/baixas?mes=2026-11&conta=sem");
    act(() => root.unmount()); caixa.remove();
    await montar("receber", [], ["receber"]);
    expect($("[data-lado-baixas]")).toBeNull();
    expect(txt($("[data-vazio]"))).toBe("Nenhum recebimento neste período.Escolha outro período.");
  });
});
