// @vitest-environment happy-dom
/**
 * Editar um lançamento conciliado pelo Extrato: a tela cheia "Editar pagamento" / "Editar recebimento" do Conta Azul.
 *  - o aviso diz a linha do banco e tem o Desfazer a conciliação;
 *  - a baixa desta linha aparece com os campos travados (os juros fora do valor, no pagar) e o total;
 *  - só a descrição tem o lápis; ela grava na hora, com a conferência de quem mudou junto.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/financeiro/extrato", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/avisos", () => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));

const despesa = {
  id: "c2", numero: "CP-1", descricao: "Extintores", status: "PAGO", origem: { tipo: "MANUAL" }, valorTotal: 100, valorPago: 100, saldo: 0,
  dataVencimento: "2026-12-01T12:00:00.000Z", dataCompetencia: "2026-12-01T12:00:00.000Z", codigoReferencia: null, observacao: "Recarga anual",
  fornecedor: { id: "f1", nome: "Fornecedor Exemplo", documento: null, ativo: true, semCadastro: false }, reembolso: null,
  categoriaId: "cat", categoria: { nome: "Manutenção", ativo: true }, centroCustoId: null, centroCusto: null, rateio: [], anexos: [], recorrenciaId: null,
  parcelaNumero: null, parcelaTotal: null, naoEditar: "Despesa paga não se edita.",
  pagamentos: [
    { id: "outro", valor: 1, jurosMulta: 0, multa: 0, desconto: 0, data: "2026-11-01T12:00:00.000Z", formaPagamento: null, conta: null },
    { id: "pg1", valor: 107, jurosMulta: 10, multa: 4, desconto: 3, data: "2026-12-05T12:00:00.000Z", formaPagamento: "PIX", conta: "Banco Exemplo" },
  ],
};
const receita = {
  id: "r9", numero: "CR-9", descricao: "Limpeza", valor: 200, status: "RECEBIDO", dataVencimento: "2026-12-10T12:00:00.000Z", cliente: { id: "k", nome: "Cliente Exemplo", cpfCnpj: null },
  categoria: null, categoriaFinanceira: null, centroCusto: null, contaBancaria: null, observacao: null, rateio: [], anexos: [], ordens: [], itens: [], notas: [], eventos: [], origem: { tipo: "MANUAL" },
  recebimentos: [{ id: "rec1", valor: 200, jurosMulta: 6, multa: 4, desconto: 1, tarifa: 2, data: "2026-12-11T12:00:00.000Z", formaPagamento: "BOLETO", contaBancaria: "Banco Exemplo", origem: "MANUAL" }],
};

let caixa: HTMLDivElement; let root: Root; let pedidos: { url: string; metodo: string; corpo: any }[];
beforeEach(() => {
  pedidos = [];
  (globalThis as any).fetch = vi.fn(async (url: string, o?: RequestInit) => {
    pedidos.push({ url, metodo: o?.method ?? "GET", corpo: o?.body ? JSON.parse(String(o.body)) : null });
    const corpo = url.includes("/detalhe") ? despesa : url.startsWith("/api/contas-receber/r9") ? receita
      : url.includes("conciliacao/desfazer") ? { linha: { itemId: "i", dia: "2026-12-05", valor: -107, descricao: "PIX ENVIADO", conta: "Banco Exemplo" }, lancamentos: [] } : [];
    return { ok: true, status: 200, json: async () => corpo, clone() { return this; } };
  });
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; });

const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };
const campo = (rotulo: string) => $<HTMLInputElement>(`[data-bloco=baixa-conciliada] input[aria-label="${rotulo}"]`)!;

const acoes = { onFechar: vi.fn(), onSalvo: vi.fn(), onDesfazer: vi.fn(), onDetalhes: vi.fn(), onClonar: vi.fn() };
async function montar(l: Record<string, unknown>) {
  Object.values(acoes).forEach((f) => f.mockClear());
  const { EditarLancamentoConciliado } = await import("@/components/financeiro/editar-lancamento-conciliado");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider as any, { permissoes: {}, role: "ADMIN" }, createElement(EditarLancamentoConciliado, { l, ...acoes } as any))); });
  await act(async () => {}); await act(async () => {});
}

describe("Editar lançamento conciliado", () => {
  it("despesa: tela cheia com o aviso, a baixa travada e só o lápis da descrição", async () => {
    await montar({ lista: "pagar", id: "c2", numero: "CP-1", descricao: "Extintores", linhaId: "p-pg1" });
    expect(txt($("[data-titulo-detalhe]"))).toBe("Editar pagamento");
    expect(txt($("[data-linha-banco]"))).toContain("“PIX ENVIADO” de 05/12/2026");
    expect(["Valor da parcela", "Data do pagamento", "Forma de pagamento", "Conta", "Valor pago", "Juros", "Multa", "Desconto"].map((r) => [campo(r).value, campo(r).disabled])).toEqual([
      ["100,00", true], ["05/12/2026", true], ["PIX", true], ["Banco Exemplo", true], ["100,00", true], ["6,00", true], ["4,00", true], ["3,00", true],
    ]);
    expect(campo("Tarifa")).toBeNull();
    expect(txt($("[data-total-baixa]"))).toContain("107,00");
    expect([!!$("[data-informar-descricao] button"), !!$("[data-informar-categoria] button"), !!$("[data-informar-centro] button")]).toEqual([true, false, false]);
    await clicar($("[data-desfazer-no-editar]"));
    expect(acoes.onDesfazer).toHaveBeenCalledOnce();
  });

  it("a descrição grava na hora, com o valor de antes", async () => {
    await montar({ lista: "pagar", id: "c2", numero: "CP-1", descricao: "Extintores", linhaId: "p-pg1" });
    await clicar($("[data-informar-descricao] button"));
    const c = $<HTMLInputElement>('input[aria-label="Descrição"]')!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(c, "Extintores 2026"); c.dispatchEvent(new Event("input", { bubbles: true })); });
    await clicar([...document.querySelectorAll("[data-informar-descricao] button")].find((b) => /salvar/i.test(b.getAttribute("aria-label") ?? b.textContent ?? ""))!);
    expect(pedidos.filter((p) => p.metodo === "PUT")).toEqual([{ url: "/api/contas-pagar/c2", metodo: "PUT", corpo: { descricao: "Extintores 2026", antes: { descricao: "Extintores" } } }]);
    expect(acoes.onSalvo).toHaveBeenCalledOnce();
  });

  it("receita: Editar recebimento, com a tarifa", async () => {
    await montar({ lista: "receber", id: "r9", numero: "CR-9", descricao: "Limpeza", linhaId: "r-rec1" });
    expect(txt($("[data-titulo-detalhe]"))).toBe("Editar recebimento");
    expect(["Valor recebido", "Juros", "Multa", "Desconto", "Tarifa"].map((r) => campo(r).value)).toEqual(["200,00", "2,00", "4,00", "1,00", "2,00"]);
    expect(txt($("[data-total-baixa]"))).toContain("203,00");
  });

  it("sem conseguir carregar: o motivo e Tentar de novo", async () => {
    const certo = (globalThis as any).fetch;
    (globalThis as any).fetch = vi.fn(async () => ({ ok: false, status: 404, json: async () => ({ erro: "Conta não encontrada." }) }));
    await montar({ lista: "pagar", id: "c2", numero: "CP-1", descricao: "Extintores", linhaId: "p-pg1" });
    expect(txt(document.body)).toContain("Conta não encontrada.");
    expect($("[data-bloco=baixa-conciliada]")).toBeNull();
    (globalThis as any).fetch = certo;
    await clicar([...document.querySelectorAll("button")].find((b) => /Tentar/.test(txt(b)))!);
    await act(async () => {});
    expect($("[data-bloco=baixa-conciliada]")).toBeTruthy();
  });
});
