// @vitest-environment happy-dom
/**
 * "Ações em lote ▾" do Contas a Pagar no desenho do Conta Azul (P7), num DOM de verdade:
 *  - o menu com os 8 nomes, na ordem (Excluir é o Cancelar);
 *  - cada janela mostra as elegíveis, as ignoradas e o motivo ANTES de confirmar, com as regras do servidor
 *    (Definir como em aberto, Marcar/Desmarcar como agendado, Alterar vencimento e/ou previsão, Alterar valor, Alterar conta);
 *  - o corpo do pedido de cada ação; o erro de validação fica no campo;
 *  - o selo "Agendado" na situação e o "Marcar como agendado" do menu da linha (a mesma rota do lote).
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { escolherNaBusca } from "../util/busca-select";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), qs: "", path: "/financeiro/contas-pagar" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => nav.path, useSearchParams: () => new URLSearchParams(nav.qs),
}));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: vi.fn(), confirmar: vi.fn(async () => true) }));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  // Um de cada vez, com os avisos primeiro: importar em paralelo cria duas cópias do módulo
  // simulado e o teste passaria a ler um `toast` que não é o da tela
  await import("@/components/ui/avisos");
  for (const m of [
    () => import("@/components/financeiro/contas-pagar-view"),
    () => import("@/components/providers/permissoes-provider"),
  ]) await m();
}, 120_000);
beforeEach(() => {
  chamadas.length = 0; nav.refresh.mockClear(); nav.qs = "";
  respostas = {
    "GET /api/cadastros/contas-bancarias": { status: 200, corpo: [{ id: "cb1", nome: "Inter PJ", ativo: true }] },
    "GET /api/preferencias/": { status: 200, corpo: { valor: null } },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 404, corpo: { erro: "não mapeado" } };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-15T15:00:00.000Z")); // "hoje" = 15/11/2026
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el).not.toBeNull();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function escolher(el: Element | null | undefined, v: string) {
  expect(el).toBeTruthy();
  // O seletor de cadastro virou o campo COM BUSCA da casa: aqui o teste faz o que a pessoa
  // faz (abre a lista e clica). O <select> nativo (enum curto) continua sendo setado direto.
  if (!(el instanceof HTMLSelectElement)) { await escolherNaBusca(el, v); await esperar(); return; }
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("change", { bubbles: true })); });
  await esperar();
}
async function montar(el: React.ReactElement, permissoes: Permissoes = permissoesTotais()) {
  if (caixa?.isConnected) { act(() => root.unmount()); caixa.remove(); }
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}
const marcar = async (escopo: string, ids: string[]) => { for (const id of ids) await clicar($(`${escopo} [data-selecao-linha=${id}]`)); };
const posts = () => chamadas.filter((c) => c.metodo === "POST");
const abrirAcao = async (acao: string) => { await clicar($("[data-acoes-lote]")); await clicar($(`[data-acao-lote=${acao}]`)); };

/* ───────── Contas a Pagar ───────── */
const base = {
  id: "cp1", numero: "CP-1", descricao: "Peças", valorTotal: 1000, valorPago: 0, saldoRestante: 1000, dataVencimento: "2026-11-20T00:00:00.000Z", status: "PENDENTE",
  categoriaId: null, categoria: null, centroCusto: null, fornecedor: { id: "f1", nome: "Elétrica Central", documento: null, ativo: true, semCadastro: false },
  temBoleto: false, notaCompra: null, pedidoCompra: null, recorrenciaId: null, refAno: null, refMes: null, valorEstimado: false,
  contaBancariaId: "cb1", previsaoPagamento: null, agendadoEm: null,
};
const contas = [
  base,
  { ...base, id: "cp2", numero: "CP-2", status: "VENCIDO", dataVencimento: "2026-10-01T00:00:00.000Z", previsaoPagamento: "2026-11-25T00:00:00.000Z" },
  { ...base, id: "cp3", numero: "CP-3", status: "PAGO_TOTAL", valorPago: 1000, saldoRestante: 0 },                       // paga
  { ...base, id: "cp4", numero: "CP-4", status: "PAGO_PARCIAL", valorPago: 400, saldoRestante: 600, agendadoEm: "2026-11-14T12:00:00.000Z" }, // em parte, agendada
  { ...base, id: "cp5", numero: "CP-5", status: "CANCELADO", saldoRestante: 0, contaBancariaId: "cb2" },
];
const props = () => ({
  contas, resumo: { VENCIDO: { v: 0, q: 0 }, VENCE_HOJE: { v: 0, q: 0 }, A_VENCER: { v: 0, q: 0 }, PAGO: { v: 0, q: 0 }, TOTAL: { v: 0, q: 0 } },
  periodo: { tipo: "todos", mes: null, de: null, ate: null, rotulo: "Todo o período" },
  filtros: { fornecedor: "", card: "", status: "", fornecedorId: "", categoria: "", centro: "", origem: "" },
  categorias: [], centros: [], fornecedores: [], total: contas.length, pagina: 1, porPagina: 25, totalFiltrado: 0, totalAberto: 0, podeImportarNf: false,
});
async function tela() {
  const { ContasPagarView } = await import("@/components/financeiro/contas-pagar-view");
  await montar(createElement(ContasPagarView, props() as any));
}
const todas = ["cp1", "cp2", "cp3", "cp4", "cp5"];
const resumo = () => txt($("[data-resumo-lote] > p"));
const erroNoCampo = () => txt($("[data-form-lote] [data-erro-campo]"));
const ok = (feitas: string[]) => ({ status: 200, corpo: { ok: true, total: 0, resumo: {}, feitas: feitas.map((id) => ({ id, numero: id.toUpperCase(), detalhe: "ok" })), ignoradas: [] } });

describe("Contas a Pagar, lote do Conta Azul (P7)", () => {
  it("o menu: as do Conta Azul, na ordem, com o Cancelar do Frivo antes do Excluir", async () => {
    await tela();
    await marcar("[data-tabela-pagar]", ["cp1"]);
    await clicar($("[data-acoes-lote]"));
    expect($$("[data-menu-lote] [data-acao-lote]").map(txt)).toEqual([
      "Definir como pago", "Definir como em aberto", "Marcar como agendado", "Desmarcar como agendado", "Alterar vencimento e/ou previsão",
      "Alterar valor", "Alterar conta", "Editar", "Cancelar", "Excluir",
    ]);
  });

  it("Editar (antes do Cancelar e do Excluir): com 2 marcadas abre a edição em lote; com 1, o Editar dela por cima do detalhe", async () => {
    await tela();
    await marcar("[data-tabela-pagar]", ["cp1", "cp2"]);
    await clicar($("[data-acoes-lote]"));
    await clicar($("[data-acao-lote=editar]"));
    expect(txt($('[role="dialog"] h3'))).toBe("Editar 2 contas");
    expect($<HTMLButtonElement>("[data-confirmar-lote]")!.disabled, "sem nada preenchido, nada a gravar").toBe(true);
    await clicar($$('[role="dialog"] button').find((b) => txt(b) === "Cancelar")!);
    await marcar("[data-tabela-pagar]", ["cp2"]); // desmarca a CP-2: sobra a CP-1
    await clicar($("[data-acoes-lote]"));
    await clicar($("[data-acao-lote=editar]"));
    expect($("[data-menu-lote]")).toBeNull();
    expect(window.location.search).toContain("conta=cp1&painel=editar");
    window.history.replaceState({}, "", "/");
  });

  it("o selo Agendado na situação (a paga em parte e agendada mostra Agendado); o menu da linha marca e desmarca pela rota do lote", async () => {
    respostas["POST /api/contas-pagar/lote"] = ok(["cp1"]);
    await tela();
    const linha = (id: string) => $(`[data-tabela-pagar] [data-selecao-linha=${id}]`)!.closest("tr")!;
    const situacao = (id: string) => txt(linha(id).querySelector("[data-situacao]"));
    expect(situacao("cp4")).toBe("Agendado");
    expect(situacao("cp1")).not.toBe("Agendado");
    await clicar(linha("cp1").querySelector('[aria-label="Ações da conta CP-1"]'));
    expect($$('[role="menuitem"]').map(txt)).not.toContain("Desmarcar como agendado");
    const item = $$('[role="menuitem"]').find((b) => txt(b) === "Marcar como agendado");
    await clicar(item!);
    expect(posts().at(-1)).toMatchObject({ url: "/api/contas-pagar/lote", corpo: { acao: "agendar", ids: ["cp1"] } });
    expect(nav.refresh).toHaveBeenCalledTimes(1);
    await clicar(linha("cp4").querySelector('[aria-label="Ações da conta CP-4"]'));
    expect($$('[role="menuitem"]').map(txt)).toContain("Desmarcar como agendado");
  });

  it("Definir como pago com juros: o campo só na que passou do prazo; soma ao total e vai no pedido", async () => {
    respostas["POST /api/contas-pagar/lote"] = ok(["cp1", "cp2"]);
    await tela();
    await marcar("[data-tabela-pagar]", ["cp1", "cp2"]);
    await abrirAcao("baixar");
    expect($$("[data-juros-conta]").map((l) => l.getAttribute("data-juros-conta"))).toEqual(["cp2"]);
    expect(txt($("[data-juros-conta=cp2]"))).toContain("Elétrica CentralR$ 1.000,00, venceu 01/10/2026");
    expect(resumo()).toContain("(R$ 2.000,00)");
    const campo = $<HTMLInputElement>("[data-juros-conta=cp2] input")!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, "20,33"); campo.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(resumo()).toContain("(R$ 2.020,33)");
    await clicar($("[data-confirmar-lote]"));
    expect(posts()[0].corpo).toMatchObject({ acao: "baixar", ids: ["cp1", "cp2"], encargos: { cp2: 20.33 } });
  });

  it("Definir como em aberto e o agendado: as elegíveis e o porquê das outras; em aberto só confirma", async () => {
    respostas["POST /api/contas-pagar/lote"] = ok(["cp3", "cp4"]);
    await tela();
    await marcar("[data-tabela-pagar]", todas);
    await abrirAcao("emAberto");
    expect(resumo()).toBe("2 serão reabertas, 3 ignoradas (2 já estão em aberto: não têm pagamento · 1 cancelada)");
    expect($("[data-motivo-lote]")).toBeNull();
    await clicar($("[data-confirmar-lote]"));
    expect(posts()[0].corpo).toEqual({ acao: "emAberto", ids: todas });
    expect($('[role="dialog"]')).toBeNull();

    await marcar("[data-tabela-pagar]", todas);
    await abrirAcao("agendar");
    expect(resumo()).toBe("2 serão agendadas, 3 ignoradas (1 já foi paga · 1 já está agendada · 1 cancelada)");
    await clicar($("[data-confirmar-lote]"));
    expect(posts().at(-1)!.corpo).toEqual({ acao: "agendar", ids: todas });
    await marcar("[data-tabela-pagar]", todas);
    await abrirAcao("desagendar");
    expect(resumo()).toBe("1 será desmarcada, 4 ignoradas (4 não estão agendadas)");
  });

  it("Alterar vencimento e/ou previsão: vencimento, previsão de pagamento ou os dois", async () => {
    respostas["POST /api/contas-pagar/lote"] = ok(["cp1"]);
    await tela();
    await marcar("[data-tabela-pagar]", ["cp1", "cp2", "cp3"]);
    await abrirAcao("vencimento");
    await clicar($('[data-modo-venc="dias"]'));
    expect($$("[data-campo-data] label").map(txt)).toEqual(["Vencimento", "Previsão de pagamento", "Os dois"]);
    await clicar($('[data-campo-venc="previsao"]'));
    expect(resumo()).toBe("1 será alterada, 2 ignoradas (1 sem previsão: escolha uma data única · 1 paga)");
    await clicar($('[data-campo-venc="ambos"]'));
    expect(resumo()).toBe("2 serão alteradas, 1 ignorada (1 paga)");
    await clicar($('[data-modo-venc="datas"]'));
    await clicar($("[data-confirmar-lote]"));
    expect(erroNoCampo()).toBe("Informe o novo vencimento ou a nova previsão de pagamento.");
    await digitar($('[data-form-lote] input[aria-label="Novo vencimento"]'), "10/12/2026");
    await digitar($('[data-form-lote] input[aria-label="Nova previsão de pagamento"]'), "12/12/2026");
    await clicar($("[data-confirmar-lote]"));
    expect(posts().at(-1)!.corpo).toEqual({ acao: "vencimento", ids: ["cp1", "cp2", "cp3"], vencimento: { modo: "datas", vencimento: "2026-12-10", previsao: "2026-12-12" } });
  });

  it("Alterar valor (só em aberto e sem pagamento) e Alterar conta (a conta de pagamento)", async () => {
    respostas["POST /api/contas-pagar/lote"] = ok(["cp1"]);
    respostas["GET /api/cadastros/contas-bancarias"] = { status: 200, corpo: [{ id: "cb1", nome: "Inter PJ", ativo: true }, { id: "cb2", nome: "Caixa da loja", ativo: true }] };
    await tela();
    await marcar("[data-tabela-pagar]", todas);
    await abrirAcao("valor");
    expect(resumo()).toContain("2 serão alteradas, 3 ignoradas");
    expect(txt($("[data-ignoradas]"))).toContain("CP-4 Já tem pagamento lançado.");
    await clicar($("[data-confirmar-lote]"));
    expect(erroNoCampo()).toBe("Informe o novo valor, maior que zero.");
  });

  it("Alterar conta: a mesma conta de pagamento; sem escolha, o erro fica no campo", async () => {
    respostas["POST /api/contas-pagar/lote"] = ok(["cp1"]);
    respostas["GET /api/cadastros/contas-bancarias"] = { status: 200, corpo: [{ id: "cb1", nome: "Inter PJ", ativo: true }, { id: "cb2", nome: "Caixa da loja", ativo: true }] };
    await tela();
    await marcar("[data-tabela-pagar]", ["cp1", "cp3", "cp5"]);
    await abrirAcao("conta");
    expect(txt($("[data-form-lote]"))).toContain("A mesma conta de pagamento para todas as marcadas.");
    await clicar($("[data-confirmar-lote]"));
    expect(erroNoCampo()).toBe("Escolha a conta de pagamento.");
    await escolher($('[name="contaBancariaId"]'), "cb2");
    expect(resumo()).toBe("1 será alterada, 2 ignoradas (1 já paga não muda: lance um estorno ou um ajuste · 1 cancelada não muda)");
    await clicar($("[data-confirmar-lote]"));
    expect(posts().at(-1)!.corpo).toEqual({ acao: "conta", ids: ["cp1", "cp3", "cp5"], contaBancariaId: "cb2" });
  });
});
