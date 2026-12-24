// @vitest-environment happy-dom
/**
 * Aprovar pagamento em Contas a pagar, num DOM de verdade: o selo, as ações do lote e da linha, o motivo da recusa e a
 * diferença entre quem paga e quem aprova. Com a exigência da empresa desligada, nada disso aparece.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/financeiro/contas-pagar", useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: vi.fn(), confirmar: vi.fn(async () => true) }));

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;
const pedidos: { url: string; corpo: any }[] = [];

beforeAll(async () => {
  await import("@/components/ui/avisos");
  await import("@/components/financeiro/contas-pagar-view");
  await import("@/components/providers/permissoes-provider");
}, 120_000);
beforeEach(() => {
  pedidos.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    if (init.method === "POST") pedidos.push({ url, corpo: JSON.parse(String(init.body)) });
    const corpo = init.method === "POST" ? { ok: true, total: 0, resumo: {}, feitas: [{ id: "cp1", numero: "CP-1", detalhe: "ok" }], ignoradas: [] }
      : url.startsWith("/api/cadastros/contas-bancarias") ? [{ id: "cb1", nome: "Inter PJ", ativo: true }] : { valor: null };
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
const desmontar = () => { if (root) act(() => root!.unmount()); caixa?.remove(); root = null; caixa = null; };
afterEach(() => { desmontar(); vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const marcar = async (...ids: string[]) => { for (const id of ids) await clicar($(`[data-tabela-pagar] [data-selecao-linha=${id}]`)); };
const menuDoLote = async () => { await clicar($("[data-acoes-lote]")); return $$("[data-menu-lote] [data-acao-lote]").map((b) => b.dataset.acaoLote); };

const base = {
  id: "cp1", numero: "CP-1", descricao: "Peças", valorTotal: 1000, valorPago: 0, saldoRestante: 1000, dataVencimento: "2099-11-20T00:00:00.000Z", status: "PENDENTE",
  categoriaId: null, categoria: null, centroCusto: null, fornecedor: { id: "f1", nome: "Elétrica Central", documento: null, ativo: true, semCadastro: false },
  temBoleto: false, notaCompra: null, pedidoCompra: null, recorrenciaId: null, refAno: null, refMes: null, valorEstimado: false,
  contaBancariaId: "cb1", previsaoPagamento: null, agendadoEm: null,
};
const daAprovacao = [
  { ...base, situacaoAprovacao: "AGUARDANDO" },
  { ...base, id: "cp2", numero: "CP-2", situacaoAprovacao: "AGUARDANDO", lancadaPorMim: true },
  { ...base, id: "cp6", numero: "CP-6", situacaoAprovacao: "RECUSADA" },
  { ...base, id: "cp7", numero: "CP-7", situacaoAprovacao: "APROVADA" },
];
const zero = { v: 0, q: 0 };
async function abrir(permissoes: Permissoes = permissoesTotais(), extra: Record<string, unknown> = {}) {
  desmontar();
  const { ContasPagarView } = await import("@/components/financeiro/contas-pagar-view");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const props = {
    contas: daAprovacao, exigeAprovacao: true, resumo: { VENCIDO: zero, VENCE_HOJE: zero, A_VENCER: zero, PAGO: zero, TOTAL: zero },
    periodo: { tipo: "todos", mes: null, de: null, ate: null, rotulo: "Todo o período" },
    filtros: { fornecedor: "", card: "", status: "", fornecedorId: "", categoria: "", centro: "", origem: "" },
    categorias: [], centros: [], fornecedores: [], total: 4, pagina: 1, porPagina: 25, totalFiltrado: 0, totalAberto: 0, podeImportarNf: false, ...extra,
  };
  const tela = createElement(ContasPagarView, props as any);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: tela })); });
  await esperar();
}

describe("Aprovar pagamento em Contas a pagar", () => {
  it("o selo no lugar do Em aberto; Aprovar e Recusar são os primeiros do lote", async () => {
    await abrir();
    expect($$("[data-tabela-pagar] [data-situacao]").map(txt)).toEqual(["Aguardando aprovação", "Aguardando aprovação", "Recusada", "Aprovada"]);
    await marcar("cp1");
    expect((await menuDoLote()).slice(0, 3)).toEqual(["aprovar", "recusar", "baixar"]);
  });

  it("sem a exigência ou sem a permissão não aparecem; quem só aprova vê só os dois", async () => {
    await abrir(permissoesTotais(), { exigeAprovacao: false, contas: [base] });
    expect($$("[data-tabela-pagar] [data-situacao]").map(txt)).toEqual(["A vencer"]);
    await marcar("cp1");
    expect(await menuDoLote()).not.toContain("aprovar");
    await abrir(montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] }));
    await marcar("cp1");
    expect(await menuDoLote()).not.toContain("aprovar");
    await abrir(montarPermissoes({ financeiro: ["visualizar", "aprovarPagamento"] }));
    await marcar("cp1");
    expect(await menuDoLote()).toEqual(["aprovar", "recusar"]);
  });

  it("aprovar várias: a própria e a já aprovada ficam de fora, com o motivo", async () => {
    await abrir();
    await marcar("cp1", "cp2", "cp6", "cp7");
    await menuDoLote();
    await clicar($("[data-acao-lote=aprovar]"));
    expect(document.body.textContent).toContain("Quem lançou a conta não aprova nem recusa.");
    expect(document.body.textContent).toContain("Já está aprovada.");
    await clicar($("[data-confirmar-lote]"));
    expect(pedidos.at(-1)!.corpo.acao).toBe("aprovar");
  });

  it("recusar pede o motivo e manda no pedido", async () => {
    await abrir();
    await marcar("cp1");
    await menuDoLote();
    await clicar($("[data-acao-lote=recusar]"));
    await clicar($("[data-confirmar-lote]"));
    expect(pedidos).toHaveLength(0);
    expect(txt($("[data-form-lote] [data-erro-campo]"))).toBe("Informe o motivo da recusa.");
    const campo = $<HTMLTextAreaElement>("[data-motivo-recusa]")!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(campo, "Valor diferente do pedido"); campo.dispatchEvent(new Event("input", { bubbles: true })); });
    await clicar($("[data-confirmar-lote]"));
    expect(pedidos.at(-1)!.corpo).toMatchObject({ acao: "recusar", ids: ["cp1"], motivo: "Valor diferente do pedido" });
  });

  it("na linha: Informar pagamento apagado até aprovar, com o motivo; Aprovar vai em um toque", async () => {
    await abrir();
    await clicar($("[data-tabela-pagar] button[aria-label='Ações da conta CP-1']"));
    const item = (id: string) => $(`[data-menu-acoes] [data-item="${id}"]`);
    expect(item("pagar")!.getAttribute("aria-disabled")).toBe("true");
    expect(item("pagar")!.getAttribute("title")).toBe("Aguardando aprovação.");
    expect(item("recusar")).not.toBeNull();
    await clicar(item("aprovar"));
    expect(pedidos.at(-1)).toEqual({ url: "/api/contas-pagar/lote", corpo: { acao: "aprovar", ids: ["cp1"] } });
  });
});
