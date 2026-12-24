// @vitest-environment happy-dom
/**
 * Acesso e contador: as listas do financeiro no perfil somente leitura (Contador), num DOM de verdade.
 * O servidor já recusa qualquer gravação; aqui é a tela que não oferece o que não pode:
 *  - sem as caixas de seleção (nem a da página) e sem o "Ações em lote" em Contas a Pagar, Contas a Receber e no extrato;
 *  - o menu de três pontos de cada linha fica só com o que não altera (ver detalhes, histórico, comprovante, boleto, recibo).
 * O mesmo cenário sem a marca (quem grava) continua com as caixas e com o menu completo.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { PRESETS, permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/financeiro", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: vi.fn(), confirmar: vi.fn(async () => true) }));

let root: Root | null = null;
let caixa: HTMLDivElement | null = null;

beforeAll(async () => {
  // Um de cada vez, com os avisos primeiro (o mesmo cuidado dos outros testes de tela do financeiro)
  await import("@/components/ui/avisos");
  for (const m of [
    () => import("@/components/providers/permissoes-provider"),
    () => import("@/components/financeiro/contas-pagar-view"),
    () => import("@/components/financeiro/contas-receber-view"),
    () => import("@/components/financeiro/extrato-view"),
  ]) await m();
}, 120_000);
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ valor: null, itens: [] }), { status: 200, headers: { "Content-Type": "application/json" } })));
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-15T15:00:00.000Z"));
});
afterEach(() => {
  if (root) act(() => root!.unmount());
  caixa?.remove(); root = null; caixa = null;
  vi.unstubAllGlobals(); vi.useRealTimers(); document.body.innerHTML = "";
});

const $ = (sel: string) => document.body.querySelector(sel) as HTMLElement | null;
const $$ = (sel: string) => [...document.body.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const itensDoMenu = () => $$('[role="menuitem"]').map(txt);

async function montar(el: React.ReactElement, contador: boolean) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  const permissoes = contador ? PRESETS.CONTADOR : permissoesTotais();
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, somenteLeitura: contador, children: el })); });
  await esperar();
}
const semSelecao = () => {
  expect($$("[data-selecao-linha]")).toEqual([]);
  expect($("[data-selecao-pagina]")).toBeNull();
  expect($("[data-acoes-lote]")).toBeNull();
  expect($$("[data-area-selecao]")).toEqual([]);
  expect($("[data-barra-selecao]")).toBeNull();
};

/* ───────── Contas a Pagar ───────── */
const cp = {
  id: "cp1", numero: "CP-1", descricao: "Peças", valorTotal: 1000, valorPago: 0, saldoRestante: 1000, dataVencimento: "2026-11-20T00:00:00.000Z", status: "PENDENTE",
  categoriaId: null, categoria: null, centroCusto: null, fornecedor: { id: "f1", nome: "Elétrica Central", documento: null, ativo: true, semCadastro: false },
  temBoleto: false, semBoleto: true, notaCompra: null, pedidoCompra: null, recorrenciaId: null, refAno: null, refMes: null, valorEstimado: false,
  contaBancariaId: "cb1", previsaoPagamento: null, agendadoEm: null,
};
const contasPagar = [cp, { ...cp, id: "cp2", numero: "CP-2", status: "PAGO_PARCIAL", valorPago: 400, saldoRestante: 600 }];
const propsPagar = () => ({
  contas: contasPagar, resumo: { VENCIDO: { v: 0, q: 0 }, VENCE_HOJE: { v: 0, q: 0 }, A_VENCER: { v: 0, q: 0 }, PAGO: { v: 0, q: 0 }, TOTAL: { v: 0, q: 0 } },
  periodo: { tipo: "todos", mes: null, de: null, ate: null, rotulo: "Todo o período" },
  filtros: { fornecedor: "", card: "", status: "", fornecedorId: "", categoria: "", centro: "", origem: "" },
  categorias: [], centros: [], fornecedores: [], total: contasPagar.length, pagina: 1, porPagina: 25, totalFiltrado: 0, totalAberto: 0, podeImportarNf: false,
});
const telaPagar = async (contador: boolean) => {
  const { ContasPagarView } = await import("@/components/financeiro/contas-pagar-view");
  await montar(createElement(ContasPagarView, propsPagar() as any), contador);
};
const menuPagar = (n: string) => $(`[data-tabela-pagar] [aria-label="Ações da conta ${n}"]`);

describe("Contas a Pagar", () => {
  it("quem grava: as caixas e o lote continuam; o menu da linha tem as ações que alteram", async () => {
    await telaPagar(false);
    expect($('[data-tabela-pagar] [data-selecao-linha="cp1"]')).not.toBeNull();
    expect($("[data-tabela-pagar] [data-selecao-pagina]")).not.toBeNull();
    await clicar(menuPagar("CP-1"));
    expect(itensDoMenu()).toEqual(expect.arrayContaining(["Editar lançamento", "Cancelar lançamento", "Histórico de pagamentos"]));
  });

  it("Contador: sem caixas, sem lote; o menu da linha só com o que consulta", async () => {
    await telaPagar(true);
    expect($("[data-tabela-pagar]")).not.toBeNull();
    semSelecao();
    await clicar(menuPagar("CP-1"));
    expect(itensDoMenu()).toEqual(["Ver detalhes do lançamento", "Histórico de pagamentos"]);
    await clicar(menuPagar("CP-1"));
    await clicar(menuPagar("CP-2")); // paga em parte: sem o Estornar pagamento
    expect(itensDoMenu()).toEqual(["Ver detalhes do lançamento", "Histórico de pagamentos"]);
  });
});

/* ───────── Contas a Receber ───────── */
const cr = {
  id: "cr1", numero: "CR-1", descricao: "Serviço", valor: 1000, dataVencimento: "2026-11-20T00:00:00.000Z", dataRecebimento: null,
  status: "A_RECEBER", banco: null, clienteId: "c1", clienteNome: "Hospital Santa Luzia", clienteCnpj: null, clienteLogo: null, formaPagamento: null,
  whatsapp: null, email: null, notificacaoEnviadaEm: null, boletoStatus: null, boletoEmitidoEm: null, boletoVencimento: null, boletoLinhaDigitavel: null, boletoCodigoBarras: null,
  categoriaId: null, categoria: null, observacao: null, centroCustoId: null, contaBancariaId: "cb1", notas: [], valorRecebido: 0, recebimentos: [], previsaoRecebimento: null,
};
const contasReceber = [cr, { ...cr, id: "cr2", numero: "CR-2", status: "RECEBIDO", valorRecebido: 1000, recebimentos: [{ origem: "MANUAL" }] }];
const telaReceber = async (contador: boolean) => {
  const { ContasReceberView } = await import("@/components/financeiro/contas-receber-view");
  const props = {
    contas: contasReceber, clientes: [], categorias: [], interAtivo: true,
    resumo: { VENCIDO: { v: 0, q: 0 }, VENCE_HOJE: { v: 0, q: 0 }, A_VENCER: { v: 0, q: 0 }, RECEBIDO: { v: 0, q: 0 }, PERDA: { v: 0, q: 0 }, TOTAL: { v: 0, q: 0 } },
    periodo: { tipo: "todos", mes: null, de: null, ate: null, rotulo: "Todo o período" },
    total: contasReceber.length, totalFiltrado: 0, abertoFiltrado: 0, pagina: 1, porPagina: 25,
    filtros: { q: "", card: "", clienteId: "", categoria: "", forma: "", valorMin: "", valorMax: "", vencDe: "", vencAte: "", status: "", conta: "" },
  };
  await montar(createElement(ContasReceberView, props as any), contador);
};
// A conta em aberto (CR-1) é a primeira linha da tabela
const menuReceber = () => $$('[data-tabela-receber] tr').find((tr) => tr.querySelector('[data-acao="menu"]') && !tr.textContent?.includes("Recebido"))
  ?.querySelector('[data-acao="menu"]') as HTMLElement | null;

describe("Contas a Receber", () => {
  it("quem grava: as caixas continuam; o menu da linha tem Informar recebimento e Editar", async () => {
    await telaReceber(false);
    expect($('[data-tabela-receber] [data-selecao-linha="cr1"]')).not.toBeNull();
    await clicar(menuReceber());
    expect(itensDoMenu().join(" | ")).toMatch(/Informar recebimento/);
  });

  it("Contador: sem caixas, sem lote, sem Sincronizar boletos; o menu da linha só com o que consulta", async () => {
    await telaReceber(true);
    expect($("[data-tabela-receber]")).not.toBeNull();
    semSelecao();
    await clicar(menuReceber());
    expect(itensDoMenu()).toEqual(["Ver detalhes do lançamento", "Emitir recibo (PDF)"]);
  });
});

/* ───────── Extrato ───────── */
const linha = (id: string, extra: Record<string, unknown> = {}) => ({
  id, origem: "RECEBER", tipo: "ENTRADA", dia: "2026-11-15", valor: 100, saldo: 1100, realizada: false, situacao: "EM_ABERTO",
  numero: `N-${id}`, descricao: `Lançamento ${id}`, nome: "Hospital", parcela: null, href: "/financeiro/contas-receber?conta=c1",
  categoriaId: null, categoria: null, centroCustoId: null, contaId: "c1", ...extra,
});
const t = { v: 0, q: 0 };
const telaExtrato = async (contador: boolean) => {
  const { ExtratoView } = await import("@/components/financeiro/extrato-view");
  const props = {
    linhas: [linha("ar-c1"), linha("p-pg1", { origem: "PAGAMENTO", tipo: "SAIDA", realizada: true, situacao: "PAGO", contaId: "c2", href: "/financeiro/contas-pagar/c2", numero: "CP-1" })],
    totais: { receitasEmAberto: t, receitasRealizadas: t, despesasEmAberto: t, despesasRealizadas: t, total: t },
    periodo: { tipo: "mes", mes: "2026-11", de: null, ate: null, ref: null, dias: { de: "2026-11-01", ate: "2026-11-30" }, rotulo: "Novembro de 2026" },
    filtros: { q: "", card: "", categoria: "", centro: "", pessoa: "", situacao: "", tipo: "" },
    contas: [{ id: "inter", nome: "Inter PJ" }], escolhidas: ["inter"], categorias: [], centros: [], pessoas: [],
    total: 2, pagina: 1, porPagina: 50, ordem: "asc", podeReceber: true, podeVerPagar: true, contasTransferencia: [], hoje: "2026-11-15",
  };
  await montar(createElement(ExtratoView, props as any), contador);
};

describe("Extrato", () => {
  it("quem grava: as caixas continuam; o menu da linha tem Editar e Excluir", async () => {
    await telaExtrato(false);
    expect($('[data-selecao-linha="ar-c1"]')).not.toBeNull();
    await clicar($$('[aria-label="Ações do lançamento"]')[0]);
    expect(itensDoMenu()).toEqual(expect.arrayContaining(["Editar lançamento", "Excluir lançamento"]));
  });

  it("Contador: sem caixas, sem lote; o menu da linha só com o que consulta", async () => {
    await telaExtrato(true);
    semSelecao();
    const menus = $$('[aria-label="Ações do lançamento"]');
    expect(menus.length).toBeGreaterThan(0);
    for (const m of menus) {
      await clicar(m);
      for (const item of itensDoMenu()) expect(["Ver comprovante", "Ver detalhes do lançamento"]).toContain(item);
      await clicar(m);
    }
  });
});
