// @vitest-environment happy-dom
/**
 * O Editar da conta conciliada com o extrato do banco, pelo detalhe de Contas a receber e de Contas a pagar: a mesma tela
 * do Extrato (só a descrição e os anexos livres). Antes abria o formulário inteiro e o servidor recusava ao salvar.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/financeiro/contas-pagar", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/avisos", () => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));

const despesa = {
  id: "c2", numero: "CP-1", descricao: "Extintores", status: "PAGO_TOTAL", origem: "MANUAL", valorTotal: 100, valorPago: 100, saldo: 0, valorEstimado: false,
  dataVencimento: "2026-12-01T12:00:00.000Z", dataCompetencia: "2026-12-01T12:00:00.000Z", codigoReferencia: null, observacao: null, motivoCancelamento: null,
  fornecedor: { id: "f1", nome: "Fornecedor Exemplo", documento: null, ativo: true, semCadastro: false }, reembolso: null, contaBancaria: null, criadoEm: "2026-12-01T12:00:00.000Z",
  categoriaId: "cat", categoria: { nome: "Manutenção", ativo: true }, centroCustoId: null, centroCusto: null, rateio: [], anexos: [], recorrenciaId: null, eventos: [],
  parcelaNumero: null, parcelaTotal: null, lancamentoId: null, lancamento: null, irmas: [], parcelas: [], naoEditar: null, baixaConciliadaId: "pg1",
  pagamentos: [{ id: "pg1", valor: 100, jurosMulta: 0, multa: 0, desconto: 0, data: "2026-12-05T12:00:00.000Z", formaPagamento: "PIX", conta: "Banco Exemplo", estornadoEm: null }],
};
const receita = {
  id: "r9", numero: "CR-9", descricao: "Limpeza", valor: 200, valorRecebido: 200, saldo: 0, status: "RECEBIDO", dataVencimento: "2026-12-10T12:00:00.000Z", criadoEm: "2026-12-01T12:00:00.000Z",
  cliente: { id: "k", nome: "Cliente Exemplo", cpfCnpj: null }, categoria: null, categoriaFinanceira: null, centroCusto: null, contaBancaria: null, observacao: null, rateio: [], anexos: [], ordens: [],
  itens: [], notas: [], eventos: [], origem: "MANUAL", baixaConciliadaId: "rec1",
  recebimentos: [{ id: "rec1", valor: 200, data: "2026-12-11T12:00:00.000Z", formaPagamento: "PIX", contaBancaria: "Banco Exemplo", origem: "MANUAL", estornadoEm: null }],
};

let caixa: HTMLDivElement; let root: Root; let urls: string[]; let baixa: "conciliada" | "livre";
beforeEach(() => {
  urls = []; baixa = "conciliada";
  (globalThis as any).fetch = vi.fn(async (url: string) => {
    urls.push(url);
    const sem = baixa === "livre" ? { baixaConciliadaId: null } : {};
    const corpo = url.includes("/detalhe") ? { ...despesa, ...sem } : url.startsWith("/api/contas-receber/r9") ? { ...receita, ...sem }
      : url.includes("conciliacao/desfazer") ? { linha: { itemId: "i", dia: "2026-12-05", valor: -100, descricao: "PIX ENVIADO", conta: "Banco Exemplo" }, lancamentos: [], bloqueio: { ESTORNAR: null, EXCLUIR: null }, outrasLinhas: 0, tarifa: 0 } : [];
    if (url.endsWith("/c2/editar")) return { ok: false, status: 404, json: async () => ({ erro: "Conta não encontrada." }), clone() { return this; } };
    return { ok: true, status: 200, json: async () => corpo, clone() { return this; } };
  });
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; });

const $ = (s: string) => document.body.querySelector(s) as HTMLElement | null;
const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };

async function detalhe(lado: "receber" | "pagar") {
  const { DetalheContaPagar } = await import("@/components/financeiro/detalhe/detalhe-conta-pagar");
  const { DetalheContaReceber } = await import("@/components/financeiro/detalhe/detalhe-conta-receber");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const props = { id: lado === "pagar" ? "c2" : "r9", onFechar: vi.fn(), onAbrirConta: vi.fn(), categorias: [] };
  await act(async () => { root.render(createElement(PermissoesProvider as any, { permissoes: {}, role: "ADMIN" }, createElement((lado === "pagar" ? DetalheContaPagar : DetalheContaReceber) as any, props))); });
  await esperar();
}

describe("Editar a conta conciliada, pelo detalhe", () => {
  it("despesa: abre a tela do Extrato, sem o formulário inteiro; o detalhe só deixa o lápis da descrição", async () => {
    await detalhe("pagar");
    expect([!!$("[data-campo-descricao] button"), !!$("[data-campo-categoria] button"), !!$("[data-campo-centro] button")]).toEqual([true, false, false]);
    await clicar($("[data-outras-acoes]"));
    expect($("[data-item=adicionar-observacao]")).toBeNull();
    await clicar($("[data-item=editar]"));
    expect($("[data-bloco=baixa-conciliada]")).toBeTruthy();
    expect(urls.some((u) => u.endsWith("/api/contas-pagar/c2/editar")), "não busca o formulário").toBe(false);
    await clicar($("[data-desfazer-no-editar]"));
    expect(urls.some((u) => u.includes("conciliacao/desfazer?movimento=p-pg1"))).toBe(true);
    expect(document.body.textContent).toContain("PIX ENVIADO");
  });

  it("receita: o mesmo", async () => {
    await detalhe("receber");
    expect([!!$("[data-campo-descricao] button"), !!$("[data-campo-categoria] button"), !!$("[data-campo-centro] button")]).toEqual([true, false, false]);
    await clicar($("[data-detalhes-editar]"));
    expect($("[data-bloco=baixa-conciliada]")).toBeTruthy();
    expect(urls.some((u) => u.includes("conciliacao/desfazer?movimento=r-rec1"))).toBe(true);
  });

  it("sem conciliação, o Editar continua o formulário inteiro", async () => {
    baixa = "livre";
    await detalhe("pagar");
    expect(!!$("[data-campo-categoria] button")).toBe(true);
    await clicar($("[data-outras-acoes]"));
    await clicar($("[data-item=editar]"));
    expect($("[data-bloco=baixa-conciliada]")).toBeNull();
    expect(urls.some((u) => u.endsWith("/api/contas-pagar/c2/editar"))).toBe(true);
  });
});
