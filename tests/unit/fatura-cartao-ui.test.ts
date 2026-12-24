// @vitest-environment happy-dom
/**
 * Cobrança C6 — a aba Faturas do cartão (DOM): abre na fatura a pagar (a mais antiga ainda devendo; sem ela, a
 * aberta); mostra o ciclo, os totais, os lançamentos (crédito com sinal de menos) e os pagamentos; as setas e a lista
 * levam a cada fatura; o cartão sem os dias mostra o aviso com o link para editar.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { faturasDoCartao, MSG_FATURA, type MovimentoCartao } from "@/lib/financeiro/fatura-cartao";
import { FaturasCartao, faturaInicial } from "@/components/financeiro/faturas-cartao";
import { formatarMoeda } from "@/lib/utils";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: () => {} }),
  usePathname: () => "/financeiro/contas-financeiras/c1", useSearchParams: () => new URLSearchParams(),
}));

const D = { diaFechamento: 5, diaVencimento: 12 };
const mov = (id: string, dia: string, valor: number, o: Partial<MovimentoCartao> = {}): MovimentoCartao => ({
  id, origem: "PAGAMENTO", tipo: "SAIDA", dia, valor, descricao: `Compra ${id}`, nome: "Posto Sol", numero: id.toUpperCase(), href: `/financeiro/contas-pagar/${id}`,
  categoriaId: null, parcela: null, ...o,
});
const MOVIMENTOS = [
  mov("a", "2026-12-20", 100), mov("b", "2027-01-02", 250.5, { parcela: "2/3" }),
  mov("e", "2027-01-03", 30, { origem: "RECEBIMENTO", tipo: "ENTRADA", descricao: "Estorno" }),
  mov("p", "2027-01-08", 100, { origem: "TRANSFERENCIA", tipo: "ENTRADA", descricao: "Pagamento da fatura", nome: "Inter PJ", numero: "", href: "" }),
  mov("c", "2027-01-06", 80),
];

let root: Root;
let caixa: HTMLDivElement;
beforeEach(() => { caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); });
afterEach(() => { act(() => root.unmount()); caixa.remove(); });

const $ = (sel: string) => document.querySelector<HTMLElement>(sel);
const href = (mes: string) => `/financeiro/contas-financeiras/c1?aba=faturas&fatura=${mes}`;
async function montar(props: Partial<Parameters<typeof FaturasCartao>[0]> = {}) {
  await act(async () => {
    root.render(createElement(FaturasCartao, {
      faturas: faturasDoCartao(MOVIMENTOS, D, "2027-01-20"), mes: null, hrefFatura: href, hrefEditar: "/financeiro/contas-financeiras/c1/editar", ...props,
    }));
  });
}

describe("aba Faturas do cartão", () => {
  it("Adicionar lançamento leva à Nova despesa com o cartão; sem permissão, não aparece", async () => {
    await montar();
    expect($("[data-adicionar-lancamento]")).toBeNull();
    await montar({ hrefAdicionar: "/financeiro/contas-pagar/nova?cartao=c1" });
    expect($("[data-adicionar-lancamento]")!.getAttribute("href")).toBe("/financeiro/contas-pagar/nova?cartao=c1");
  });

  it("a parcela dos próximos meses: a fatura aparece como Futura e não se paga; a tela abre na de agora", async () => {
    const faturas = faturasDoCartao([mov("x", "2027-01-10", 50, { emAberto: { contaId: "x" } }), mov("y", "2027-01-10", 50, { mesDaCompra: "2027-03", emAberto: { contaId: "y" } })], D, "2027-01-20");
    const pagar = { cartaoId: "c1", hoje: "2027-01-20", contaPadraoId: null, contas: [] } as any;
    await montar({ faturas, pagar });
    expect($("[data-fatura]")!.dataset.fatura).toBe("2027-02");
    expect($("[data-pagar-fatura]")).not.toBeNull();
    await montar({ faturas, pagar, mes: "2027-03" });
    expect($("[data-fatura-situacao]")!.textContent).toBe("Futura");
    expect($("[data-pagar-fatura]")).toBeNull();
  });

  it("abre na fatura a pagar: o ciclo, os totais, os lançamentos (o estorno com menos) e o pagamento", async () => {
    await montar();
    expect($("[data-fatura]")!.dataset.fatura).toBe("2027-01");
    expect($("[data-fatura-titulo]")!.textContent).toBe("Fatura de jan/2027");
    expect($("[data-fatura-situacao]")!.textContent).toBe("Paga em parte");
    expect($("[data-fatura-total]")!.textContent).toBe(formatarMoeda(320.5));
    expect($("[data-fatura-pago]")!.textContent).toBe(formatarMoeda(100));
    expect($("[data-fatura-a-pagar]")!.textContent).toBe(formatarMoeda(220.5));
    expect($("[data-fatura-ciclo]")!.textContent).toContain("Lançamentos de 06/12/2026 a 05/01/2027.");
    expect([...document.querySelectorAll<HTMLElement>("tr[data-lancamento-fatura]")].map((l) => l.dataset.lancamentoFatura)).toEqual(["a", "b", "e"]);
    const b = $('tr[data-lancamento-fatura="b"]')!;
    expect(b.textContent).toContain("Compra b (2/3)");
    expect(b.querySelector("a")!.getAttribute("href")).toBe("/financeiro/contas-pagar/b");
    expect($('tr[data-lancamento-fatura="e"]')!.textContent).toContain(`− ${formatarMoeda(30)}`);
    expect($('[data-pagamento-fatura="p"]')!.textContent).toContain("de Inter PJ");
  });

  it("as setas e a lista levam a cada fatura; a escolhida fica marcada", async () => {
    await montar({ mes: "2027-02" });
    expect($("[data-fatura]")!.dataset.fatura).toBe("2027-02");
    expect($("[data-fatura-situacao]")!.textContent).toBe("Aberta");
    expect($("[data-fatura-anterior]")!.getAttribute("href")).toBe(href("2027-01"));
    expect($("[data-fatura-proxima]")).toBeNull();
    expect([...document.querySelectorAll<HTMLElement>("[data-item-fatura]")].map((l) => [l.dataset.itemFatura, l.getAttribute("aria-current")]))
      .toEqual([["2027-02", "true"], ["2027-01", null]]);
  });

  it("fatura sem lançamento: a frase de vazio; sem pagamento, não mostra a seção", async () => {
    await montar({ faturas: faturasDoCartao([], D, "2027-01-20") });
    expect($("[data-fatura-vazia]")!.textContent).toBe(MSG_FATURA.vazia);
    expect($("[data-fatura-pagamentos]")).toBeNull();
  });

  it("saldo anterior: na fechada, a linha e o total; na que passou, para onde foi; na aberta, o aviso do que falta na anterior", async () => {
    const pagar = mov("p", "2026-12-10", 60, { origem: "TRANSFERENCIA", tipo: "ENTRADA", faturaMes: "2026-12", descricao: "Pagamento da fatura" });
    const fs = faturasDoCartao([mov("a", "2026-12-01", 100), pagar, mov("b", "2027-01-02", 30)], D, "2027-01-20");
    await montar({ faturas: fs, mes: "2027-01" });
    expect($("[data-saldo-anterior]")!.textContent).toContain(formatarMoeda(40));
    expect($("[data-fatura-total]")!.textContent).toBe(formatarMoeda(70));
    expect($("[data-fatura-a-pagar]")!.textContent).toBe(formatarMoeda(70));
    await montar({ faturas: fs, mes: "2026-12" });
    expect($("[data-fatura-passou]")!.textContent).toBe(`Faltaram ${formatarMoeda(40)}, somados na fatura de jan/2027.`);
    expect($('[data-fatura-situacao="PASSOU"]')!.textContent).toBe("Passou para a próxima");
    await montar({ faturas: fs, mes: "2027-02" });
    expect($("[data-fatura-falta-anterior]")!.textContent).toBe(`Faltam ${formatarMoeda(70)} da fatura de jan/2027.`);
  });

  it("cartão sem os dias: o aviso com o link para editar", async () => {
    await montar({ faturas: null, aviso: MSG_FATURA.semDias });
    expect($("[data-faturas-aviso]")!.textContent).toContain(MSG_FATURA.semDias);
    expect($("[data-faturas-aviso] a")!.getAttribute("href")).toBe("/financeiro/contas-financeiras/c1/editar");
  });

  it("somente leitura (Contador): o aviso sem o link para editar o cartão", async () => {
    await montar({ faturas: null, aviso: MSG_FATURA.semDias, hrefEditar: null });
    expect($("[data-faturas-aviso]")!.textContent).toContain(MSG_FATURA.semDias);
    expect($("[data-faturas-aviso] a")).toBeNull();
  });

  it("a fatura que abre: a pedida; senão a que está para pagar; senão a aberta", () => {
    const fs = faturasDoCartao([mov("a", "2026-10-01", 10), mov("b", "2026-11-01", 10)], D, "2027-01-20");
    expect(faturaInicial(fs, "2026-12")!.mes).toBe("2026-12");
    expect(faturaInicial(fs, "1999-01")!.mes).toBe("2027-01"); // os 20,00 de out e nov passaram até a última fechada
    expect(faturaInicial(faturasDoCartao([], D, "2027-01-20"), null)!.mes).toBe("2027-02");
  });
});
