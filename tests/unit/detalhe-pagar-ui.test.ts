// @vitest-environment happy-dom
/**
 * Detalhe do lançamento no Contas a pagar (docs/financeiro/detalhe-do-lancamento.md, PR C), num DOM de verdade:
 *  - clicar na conta abre "Detalhes da despesa" por cima da lista (?conta=), o MESMO painel do receber;
 *  - os blocos e rótulos do Conta Azul (p00–p02): Fornecedor, Tipo de despesa, Valor pago, Desconto R$ sem tarifas,
 *    o relógio do agendado;
 *  - "Ações ▾" da linha em aberto na ordem do Conta Azul (Informar pagamento, Marcar/Desmarcar agendado, Editar);
 *  - rodapé: Voltar | Outras ações ▾ | Editar | Informar pagamento;
 *  - "Informar pagamento" empilhado (&painel=pagar): Cancelar e Esc voltam um nível; o POST manda o valor que saiu e a
 *    parte de juros e multa; juros só com o saldo inteiro;
 *  - da lista (⋮ › Informar pagamento): uma entrada só; Cancelar volta para a lista;
 *  - linha do pagamento: Estornar (já escolhido) e Baixar comprovante; parcela e as parcelas irmãs;
 *  - sem Financeiro › fluxo de caixa: só leitura.
 * Os dados são inventados.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/financeiro/contas-pagar", useSearchParams: () => new URLSearchParams(nav.qs),
}));
const avisos = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: avisos.toast }));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  await import("@/components/ui/avisos");
  for (const m of [() => import("@/components/financeiro/contas-pagar-view"), () => import("@/components/providers/permissoes-provider")]) await m();
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  nav.refresh.mockClear(); nav.push.mockClear(); nav.replace.mockClear(); nav.qs = ""; avisos.toast.mockClear();
  try { localStorage.clear(); } catch { /* sem storage */ }
  window.history.replaceState(null, "", "/financeiro/contas-pagar");
  respostas = {
    "GET /api/cadastros/contas-bancarias": { status: 200, corpo: [{ id: "cb1", nome: "Banco Exemplo", ativo: true }] },
    "GET /api/cadastros/centros-custo": { status: 200, corpo: [{ id: "cc1", nome: "Manutenção", ativo: true }] },
    "GET /api/cadastros/categorias-financeiras": { status: 200, corpo: [{ id: "cat1", nome: "Peças", cor: "#0E7490", ativo: true, tipo: "DESPESA" }] },
    "GET /api/preferencias/": { status: 200, corpo: { valor: null } },
    "PUT /api/preferencias/": { status: 200, corpo: { ok: true } },
    "GET /api/contas-pagar/cp1/detalhe": { status: 200, corpo: DETALHE },
    "GET /api/contas-pagar/cp2/detalhe": { status: 200, corpo: PAGA },
    "GET /api/contas-pagar/p2/detalhe": { status: 200, corpo: PARCELA },
    "GET /api/contas-pagar/p3/detalhe": { status: 200, corpo: { ...PARCELA, id: "p3", numero: "CP-2026-0203", parcelaNumero: 3 } },
    "GET /api/contas-pagar/cp2/pagamentos": { status: 200, corpo: [
      { id: "pg1", valor: 105, jurosMulta: 5, dataPagamento: "2026-11-10T00:00:00.000Z", formaPagamento: "PIX", banco: "Banco Exemplo", estornadoEm: null, comprovante: "data:application/pdf;base64,AAAA" },
      { id: "pg0", valor: 20, jurosMulta: null, dataPagamento: "2026-11-01T00:00:00.000Z", formaPagamento: "PIX", banco: "Banco Exemplo", estornadoEm: null, comprovante: null },
    ] },
    "POST /api/contas-pagar/cp1/pagamentos": { status: 201, corpo: { id: "cp1" } },
    "POST /api/contas-pagar/lote": { status: 200, corpo: { ok: 1, ignoradas: [] } },
    "PUT /api/contas-pagar/cp1": { status: 200, corpo: { ok: true } },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && (url === u || url.startsWith(u.endsWith("/") ? u : `${u}?`)); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 404, corpo: { erro: "não mapeado" } };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-11-15T15:00:00.000Z"));
});
afterEach(() => {
  act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.useRealTimers();
  document.body.innerHTML = ""; window.history.replaceState(null, "", "/");
});

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el).not.toBeNull(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el).not.toBeNull();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
const tecla = async (key: string) => { await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })); }); await esperar(); };
const itensDoMenu = () => $$("[data-menu-acoes] [data-item]").map((i) => [i.getAttribute("data-item"), txt(i)]);
const endereco = () => `${window.location.pathname}${window.location.search}`;
const rotulos = (sel: string) => [
  ...$$(`${sel} dt`).filter((d) => !d.closest("[data-quadro-valores]")).map((d) => txt(d)),
  ...$$(`${sel} [data-valor-grande] > p:first-child`).map((p) => txt(p)),
];

const DETALHE = {
  id: "cp1", numero: "CP-2026-0101", descricao: "Peças do compressor", status: "PENDENTE", origem: "MANUAL",
  valorTotal: 1200, valorPago: 0, saldo: 1200, valorEstimado: false,
  dataVencimento: "2026-11-20T00:00:00.000Z", dataPagamento: null, dataCompetencia: "2026-11-01T00:00:00.000Z", previsaoPagamento: null,
  codigoReferencia: "PED-77", formaPagamento: "PIX", observacao: null, motivoCancelamento: null, criadoEm: "2026-11-01T12:00:00.000Z",
  agendadoEm: null, agendadoPor: null,
  fornecedor: { id: "fA", nome: "Elétrica Exemplo", documento: "33444555000166", ativo: true, semCadastro: false }, reembolso: null,
  categoriaId: "cat1", categoria: { nome: "Peças", ativo: true }, centroCustoId: "cc1", centroCusto: { nome: "Manutenção", ativo: true },
  contaBancariaId: "cb1", contaBancaria: { nome: "Banco Exemplo", ativo: true }, banco: null,
  rateio: [], anexos: [], projeto: null, notaCompra: null, pedidoCompra: null, recorrencia: null, recorrenciaId: null,
  parcelaNumero: null, parcelaTotal: null, lancamentoId: null, parcelas: [],
  linhaDigitavel: null, codigoBarrasBoleto: null, pagamentos: [],
  eventos: [{ id: "criada-cp1", tipo: "CRIADA", detalhe: null, criadoEm: "2026-11-01T12:00:00.000Z", usuario: "Ana Exemplo" }],
  naoEditar: null, contaPadraoId: "cb1",
};
const PAGA = {
  ...DETALHE, id: "cp2", numero: "CP-2026-0102", status: "PAGO_TOTAL", valorTotal: 125, valorPago: 125, saldo: 0, naoEditar: "Conta já paga não muda: lance um estorno ou um ajuste.",
  pagamentos: [
    { id: "pg1", valor: 105, jurosMulta: 5, multa: 0, desconto: 0, data: "2026-11-10T00:00:00.000Z", formaPagamento: "PIX", conta: "Banco Exemplo", observacao: null, temComprovante: true, usuario: "Ana Exemplo", estornadoEm: null, motivoEstorno: null, estornadoPor: null },
    { id: "pg0", valor: 20, jurosMulta: 0, multa: 0, desconto: 0, data: "2026-11-01T00:00:00.000Z", formaPagamento: "PIX", conta: "Banco Exemplo", observacao: null, temComprovante: false, usuario: null, estornadoEm: null, motivoEstorno: null, estornadoPor: null },
  ],
};
const PARCELA = {
  ...DETALHE, id: "p2", numero: "CP-2026-0202", descricao: "Compressor novo", valorTotal: 400, saldo: 400, parcelaNumero: 2, parcelaTotal: 3, lancamentoId: "p1",
  agendadoEm: "2026-11-14T13:00:00.000Z", agendadoPor: "Ana Exemplo",
  parcelas: [1, 2, 3].map((n) => ({ id: `p${n}`, numero: `CP-2026-020${n}`, valorTotal: 400, saldo: n === 1 ? 0 : 400, status: n === 1 ? "PAGO_TOTAL" : "PENDENTE", dataVencimento: `2026-1${n - 1}-20T00:00:00.000Z`, parcelaNumero: n, parcelaTotal: 3, agendadoEm: null })),
};

const linha = (o: Record<string, unknown> = {}) => ({
  id: "cp1", numero: "CP-2026-0101", descricao: "Peças do compressor", valorTotal: 1200, valorPago: 0, saldoRestante: 1200,
  dataVencimento: "2026-11-20T00:00:00.000Z", status: "PENDENTE", categoriaId: "cat1", categoria: null, centroCusto: { id: "cc1", nome: "Manutenção", ativo: true },
  fornecedor: { id: "fA", nome: "Elétrica Exemplo", documento: null, ativo: true, semCadastro: false },
  temBoleto: false, notaCompra: null, pedidoCompra: null, recorrenciaId: null, refAno: null, refMes: null, valorEstimado: false, contaBancariaId: "cb1", formaPagamento: "PIX",
  ...o,
});
const props = (o: Record<string, unknown> = {}) => ({
  contas: [linha(), linha({ id: "cp2", numero: "CP-2026-0102", status: "PAGO_TOTAL", valorTotal: 125, valorPago: 125, saldoRestante: 0 })],
  resumo: { VENCIDO: { v: 0, q: 0 }, VENCE_HOJE: { v: 0, q: 0 }, A_VENCER: { v: 1200, q: 1 }, PAGO: { v: 125, q: 1 }, TOTAL: { v: 1325, q: 2 } },
  periodo: { tipo: "mes", mes: "2026-11", de: null, ate: null, rotulo: "Novembro de 2026" },
  categorias: [{ id: "cat1", nome: "Peças", cor: "#0E7490", ativo: true, tipo: "DESPESA" }], centros: [], fornecedores: [],
  total: 2, pagina: 1, porPagina: 25, totalFiltrado: 1325, totalAberto: 1200, podeImportarNf: false, contaPadraoId: "cb1",
  ...o, filtros: { fornecedor: "", card: "", status: "", fornecedorId: "", categoria: "", centro: "", origem: "", conta: "", ...(o.filtros as object | undefined) },
});
async function tela(o: Record<string, unknown> = {}, permissoes: Permissoes = permissoesTotais()) {
  if (caixa?.isConnected) { act(() => root.unmount()); caixa.remove(); }
  const { ContasPagarView } = await import("@/components/financeiro/contas-pagar-view");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, usuarioId: "u1", empresaId: "e1", children: createElement(ContasPagarView, props(o) as any) } as any)); });
  await esperar();
}
const abrirConta = async (id = "cp1") => { await clicar($(`[data-tabela-pagar] [data-abrir-detalhes="${id}"]`)); };

describe("PR C — o painel Detalhes da despesa", () => {
  it("clicar na conta abre o painel por cima da lista e empilha ?conta=; Voltar fecha e a lista fica igual", async () => {
    await tela();
    await abrirConta();
    expect(endereco()).toBe("/financeiro/contas-pagar?conta=cp1");
    expect(txt($("[data-titulo-detalhe]"))).toBe("Detalhes da despesa");
    expect($("[data-painel-detalhe]")!.getAttribute("data-lado")).toBe("pagar");
    expect(txt($("[data-detalhe-numero]"))).toBe("CP-2026-0101");
    expect(chamadas.some((c) => c.url === "/api/contas-pagar/cp1/detalhe")).toBe(true);
    await clicar($("[data-detalhes-voltar]"));
    expect($("[data-painel-detalhe]")).toBeNull();
    expect(endereco()).toBe("/financeiro/contas-pagar");
  });

  it("os blocos do Conta Azul (p00): Fornecedor, Tipo de despesa…; a tabela com Desconto R$; o quadro com Valor pago e sem Tarifas", async () => {
    await tela();
    await abrirConta();
    expect(rotulos("[data-bloco=lancamento]").slice(0, 8)).toEqual([
      "Fornecedor", "Tipo de despesa", "Data de competência", "Categoria", "Centro de custo", "Código de referência", "Vencimento", "Descrição",
    ]);
    expect(rotulos("[data-bloco=lancamento]").at(-1)).toBe("Valor total");
    expect(txt($("[data-campo-tipo] dd"))).toBe("Lançamento manual");
    expect(txt($("[data-bloco=lancamento] h3"))).toBe("Informações de lançamento");
    expect($$("[data-bloco=lancamento] h3").map(txt)).toContain("Informações detalhadas do pagamento");
    expect($$("[data-tabela-movimentos] [role=columnheader]").map(txt)).toEqual(["Vencimento", "Forma de pagamento", "Conta", "Valor R$", "Juros/Multa R$", "Desconto R$", "Situação", ""]);
    expect(txt($("[data-total-recebido] p"))).toBe("Valor pago (R$)");
    expect($$("[data-linha-quadro]").map((l) => l.getAttribute("data-linha-quadro"))).toEqual(["parcelas", "descontos", "juros", "multas"]);
    expect(txt($("[data-total-aberto] p:last-child"))).toBe("1.200,00");
  });

  it("Ações ▾ da linha em aberto na ordem do Conta Azul; o rodapé é Voltar | Outras ações ▾ | Editar | Informar pagamento", async () => {
    await tela();
    await abrirConta();
    await clicar($("[data-acoes-linha=em-aberto]"));
    expect(itensDoMenu()).toEqual([["pagar", "Informar pagamento"], ["agendar", "Marcar como agendado"], ["editar", "Editar"]]);
    expect($("[data-menu-acoes] [data-item=editar]")!.getAttribute("href"), "PR E: empilha, não navega").toBeNull();
    await clicar($("[data-acoes-linha=em-aberto]"));
    const rodape = $("[data-rodape-detalhe]")!;
    expect([...rodape.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") ?? txt(b))).toEqual(["Voltar", "Outras ações", "Editar", "Informar pagamento"]);
    await clicar($("[data-outras-acoes]"));
    expect(itensDoMenu().map(([k]) => k)).toEqual(["adicionar-anexos", "adicionar-observacao", "editar", "agendar", "clonar-lancamento", "historico", "adicionar-boleto", "tornar-recorrente", "cancelar"]);
  });

  it("Marcar como agendado (da linha): a rota do lote, uma conta só; o painel relê a conta", async () => {
    await tela();
    await abrirConta();
    await clicar($("[data-acoes-linha=em-aberto]"));
    await clicar($("[data-menu-acoes] [data-item=agendar]"));
    expect(chamadas.find((c) => c.metodo === "POST")).toMatchObject({ url: "/api/contas-pagar/lote", corpo: { acao: "agendar", ids: ["cp1"] } });
    expect(avisos.toast).toHaveBeenCalledWith("Conta CP-2026-0101 agendada.");
    expect(chamadas.filter((c) => c.url === "/api/contas-pagar/cp1/detalhe")).toHaveLength(2);
  });

  it("parcela agendada: título da parcela, o relógio na situação, Desmarcar como agendado e as parcelas irmãs", async () => {
    await tela({ filtros: { conta: "p2" } });
    expect(txt($("[data-titulo-detalhe]"))).toBe("Detalhes da parcela 2/3");
    expect($("[data-bloco=competencia]")).not.toBeNull();
    expect($("[data-linha-aberta] [data-relogio-agendado]")).not.toBeNull();
    expect(txt($("[data-linha-aberta] [data-detalhe-situacao]"))).toBe("agendado em 14/11/2026");
    expect($("[data-detalhe-agendado]")).not.toBeNull();
    await clicar($("[data-acoes-linha=em-aberto]"));
    expect(itensDoMenu().map(([k]) => k)).toEqual(["pagar", "desagendar", "editar"]);
    await clicar($("[data-acoes-linha=em-aberto]"));
    await clicar($("[data-secao=parcelas] [data-alternar-secao]"));
    expect($$("[data-parcela-detalhe]")).toHaveLength(3);
    expect($("[data-parcela-detalhe='2']")!.getAttribute("aria-current")).toBe("true");
    await clicar($("[data-parcela-detalhe='3'] button"));
    expect(txt($("[data-detalhe-numero]"))).toBe("CP-2026-0203");
  });

  it("link direto (?conta= lido pelo servidor): fechar tira o parâmetro no lugar", async () => {
    window.history.replaceState(null, "", "/financeiro/contas-pagar?conta=cp1");
    await tela({ filtros: { conta: "cp1" } });
    expect($("[data-painel-detalhe]")).not.toBeNull();
    await tecla("Escape");
    expect($("[data-painel-detalhe]")).toBeNull();
    expect(endereco()).toBe("/financeiro/contas-pagar");
  });
});

describe("PR C — Informar pagamento empilhado", () => {
  it("abre por cima do detalhe (&painel=pagar): Juros, Multa e Desconto (PR D), sem Tarifa; Cancelar e Esc voltam UM nível", async () => {
    await tela();
    await abrirConta();
    await clicar($("[data-detalhes-pagar]"));
    expect(endereco()).toBe("/financeiro/contas-pagar?conta=cp1&painel=pagar");
    expect($("[data-painel-informar=despesa]")).not.toBeNull();
    expect($$("[data-encargo]").map((e) => e.getAttribute("data-encargo"))).toEqual(["juros", "multa", "desconto"]);
    expect(txt($("[data-painel-informar] [data-titulo-detalhe]"))).toBe("Informar pagamento");
    await clicar($("[data-cancelar-informar]"));
    expect($("[data-painel-informar]")).toBeNull();
    expect($("[data-painel-detalhe]")).not.toBeNull();
    expect(endereco()).toBe("/financeiro/contas-pagar?conta=cp1");
    await clicar($("[data-detalhes-pagar]"));
    await tecla("Escape");
    expect($("[data-painel-informar]")).toBeNull();
    expect($("[data-detalhes-conta=cp1]")).not.toBeNull();
  });

  it("pagamento parcial: o POST manda o valor e nenhum juro; o painel volta ao detalhe e a lista recarrega", async () => {
    await tela();
    await abrirConta();
    await clicar($("[data-detalhes-pagar]"));
    await digitar($("[data-valor-informar]"), "400,00");
    expect(txt($("[data-aviso-parcial]"))).toBe("Pagamento parcial: continuam em aberto R$ 800,00.");
    await clicar($("[data-confirmar-informar]"));
    const post = chamadas.find((c) => c.metodo === "POST" && c.url === "/api/contas-pagar/cp1/pagamentos");
    expect(post?.corpo).toMatchObject({ valor: 400, jurosMulta: null, formaPagamento: "PIX", contaBancariaId: "cb1", comprovante: null });
    expect(avisos.toast).toHaveBeenCalledWith("Pagamento de R$ 400,00 registrado. Saldo de R$ 800,00.");
    expect($("[data-painel-informar]")).toBeNull();
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("juros e multa: só com o saldo inteiro; o POST manda o valor que saiu e a parte de juros e multa (D11)", async () => {
    await tela();
    await abrirConta();
    await clicar($("[data-detalhes-pagar]"));
    await digitar($("[data-encargo=juros]"), "12,00");
    await digitar($("[data-encargo=multa]"), "3,00");
    expect(txt($("[data-total-informar]"))).toMatch(/^Total Pago\s*R\$\s1\.215,00$/);
    await digitar($("[data-valor-informar]"), "1.000,00");
    expect(txt($("[data-motivo-informar]"))).toBe("Juros e multa entram só no pagamento do saldo inteiro (R$ 1.200,00).");
    expect($<HTMLButtonElement>("[data-confirmar-informar]")!.disabled).toBe(true);
    await digitar($("[data-valor-informar]"), "1.300,00");
    expect(txt($("[data-motivo-informar]"))).toBe("O valor pago passa do saldo (R$ 1.200,00). Lance a diferença em Juros ou Multa.");
    await digitar($("[data-valor-informar]"), "1.200,00");
    await clicar($("[data-confirmar-informar]"));
    const post = chamadas.find((c) => c.metodo === "POST" && c.url === "/api/contas-pagar/cp1/pagamentos");
    expect(post?.corpo).toMatchObject({ valor: 1215, jurosMulta: 15, multa: 3, desconto: 0 });
    expect(avisos.toast).toHaveBeenCalledWith("Pagamento de R$ 1.215,00 registrado, com R$ 15,00 de juros ou multa. Conta quitada.");
  });

  it("PR D — desconto: só na quitação; sai do Total Pago e vai no POST à parte (o valor é o que sai do banco)", async () => {
    await tela();
    await abrirConta();
    await clicar($("[data-detalhes-pagar]"));
    await digitar($("[data-encargo=desconto]"), "50,00");
    expect(txt($("[data-total-informar]"))).toMatch(/^Total Pago\s*R\$\s1\.150,00$/);
    await digitar($("[data-valor-informar]"), "1.000,00");
    expect(txt($("[data-motivo-informar]"))).toBe("Juros, multa e desconto entram só no pagamento do saldo inteiro (R$ 1.200,00).");
    expect($<HTMLButtonElement>("[data-confirmar-informar]")!.disabled).toBe(true);
    await digitar($("[data-valor-informar]"), "1.200,00");
    await digitar($("[data-encargo=juros]"), "10,00");
    await digitar($("[data-encargo=multa]"), "2,50");
    expect(txt($("[data-total-informar]"))).toMatch(/^Total Pago\s*R\$\s1\.162,50$/);
    await clicar($("[data-confirmar-informar]"));
    const post = chamadas.find((c) => c.metodo === "POST" && c.url === "/api/contas-pagar/cp1/pagamentos");
    expect(post?.corpo).toMatchObject({ valor: 1162.5, jurosMulta: 12.5, multa: 2.5, desconto: 50 });
    expect(String(avisos.toast.mock.calls.at(-1)?.[0]).replace(/ /g, " "))
      .toBe("Pagamento de R$ 1.162,50 registrado, com R$ 12,50 de juros ou multa e R$ 50,00 de desconto. Conta quitada.");
  });

  it("PR D — a linha do pagamento com desconto: Valor = o que abateu a conta; Juros/Multa e Desconto à parte; o quadro separa Juros, Multas e Descontos", async () => {
    respostas["GET /api/contas-pagar/cp2/detalhe"] = { status: 200, corpo: { ...PAGA, valorTotal: 112, valorPago: 112, pagamentos: [
      { ...PAGA.pagamentos[0], id: "pg2", valor: 112, jurosMulta: 15, multa: 4, desconto: 3 },
    ] } };
    await tela();
    await abrirConta("cp2");
    const pg2 = $("[data-linha-movimento=pg2]")!;
    expect([...pg2.querySelectorAll("[role=cell]")].slice(3, 6).map((c) => txt(c.lastElementChild))).toEqual(["100,00", "15,00", "3,00"]);
    const quadro = $("[data-quadro-valores]")!;
    const linhaDoQuadro = (rotulo: string) => txt([...quadro.querySelectorAll("dt")].find((d) => txt(d).startsWith(rotulo))!.parentElement);
    expect(linhaDoQuadro("Juros")).toMatch(/0,00\s*11,00$/);
    expect(linhaDoQuadro("Multas")).toMatch(/0,00\s*4,00$/);
    expect(linhaDoQuadro("Descontos")).toMatch(/0,00\s*3,00$/);
    expect(txt($("[data-total-recebido] p:last-child"))).toBe("112,00");
  });

  it("o servidor recusou: o erro fica no painel e nada fecha", async () => {
    respostas["POST /api/contas-pagar/cp1/pagamentos"] = { status: 409, corpo: { erro: "O saldo da conta mudou. Confira o valor e tente de novo." } };
    await tela();
    await abrirConta();
    await clicar($("[data-detalhes-pagar]"));
    await clicar($("[data-confirmar-informar]"));
    expect(txt($("[data-erro-informar]"))).toBe("O saldo da conta mudou. Confira o valor e tente de novo.");
    expect($("[data-painel-informar]")).not.toBeNull();
  });

  it("da lista (⋮ › Informar pagamento): abre o detalhe com o painel numa entrada só; Cancelar volta para a lista", async () => {
    await tela();
    await clicar($("[data-tabela-pagar] [data-linha-conta=cp1] [data-menu-acoes-gatilho], [data-tabela-pagar] [data-linha-conta=cp1] button[aria-label='Ações da conta CP-2026-0101']"));
    await clicar($("[data-menu-acoes] [data-item=pagar]"));
    expect(endereco()).toBe("/financeiro/contas-pagar?conta=cp1&painel=pagar");
    expect($("[data-painel-informar=despesa]")).not.toBeNull();
    await clicar($("[data-cancelar-informar]"));
    expect($("[data-painel-informar]")).toBeNull();
    expect($("[data-painel-detalhe]")).toBeNull();
    expect(endereco()).toBe("/financeiro/contas-pagar");
  });
});

describe("PR E — Editar lançamento empilhado", () => {
  const EDITAR = {
    titulo: "Editar lançamento", subtitulo: "Elétrica Exemplo",
    conta: {
      id: "cp1", numero: "CP-2026-0101", contraparteId: "f:fA", fornecedorTexto: null, fornecedorCnpj: null, colaborador: null,
      descricao: "Peças do compressor", valorTotal: 1200, valorPago: 0, dataVencimento: "2026-11-20", dataCompetencia: "2026-11-01",
      previsaoPagamento: null, formaPagamento: "PIX", contaBancariaId: "cb1", categoriaId: "cat1", centroCustoId: "cc1",
      codigoReferencia: "PED-77", observacao: null, linhaDigitavel: null, projetoId: null, rateio: [], recorrenciaId: null,
      recorrenciaSemFim: false, contraparteTravada: null, aceitaObra: false,
    },
  };
  beforeEach(() => { respostas["GET /api/contas-pagar/cp1/editar"] = { status: 200, corpo: EDITAR }; });
  const abrirEditar = async () => {
    await tela();
    await abrirConta();
    await clicar($("[data-acoes-linha=em-aberto]"));
    await clicar($("[data-menu-acoes] [data-item=editar]"));
  };

  it("Ações ▾ › Editar empilha &painel=editar com o formulário da conta; Voltar e Esc voltam UM nível", async () => {
    await abrirEditar();
    expect(endereco()).toBe("/financeiro/contas-pagar?conta=cp1&painel=editar");
    expect(chamadas.some((c) => c.url === "/api/contas-pagar/cp1/editar")).toBe(true);
    const painel = $("[data-painel-editar=despesa]")!;
    expect(painel).not.toBeNull();
    expect(txt(painel.querySelector("[data-titulo-detalhe]"))).toBe("Editar lançamento");
    // Como no Conta Azul, a descrição aparece como texto; o lápis abre o campo
    expect(txt(painel.querySelector('[data-lapis-fechado="Descrição"]'))).toBe("Peças do compressor");
    await clicar(painel.querySelector('[data-lapis="Descrição"]'));
    expect(painel.querySelector<HTMLInputElement>("input[value='Peças do compressor']")).not.toBeNull();
    await clicar(painel.querySelector("[data-voltar]"));
    expect($("[data-painel-editar]")).toBeNull();
    expect($("[data-detalhes-conta=cp1]")).not.toBeNull();
    expect(endereco()).toBe("/financeiro/contas-pagar?conta=cp1");
    await clicar($("[data-acoes-linha=em-aberto]"));
    await clicar($("[data-menu-acoes] [data-item=editar]"));
    await tecla("Escape");
    expect($("[data-painel-editar]")).toBeNull();
    expect($("[data-detalhes-conta=cp1]")).not.toBeNull();
  });

  it("Salvar: um PUT na conta e volta ao detalhe, que relê a conta (não vai para a lista)", async () => {
    await abrirEditar();
    const lidas = chamadas.filter((c) => c.url === "/api/contas-pagar/cp1/detalhe").length;
    await clicar($("[data-painel-editar] [data-salvar]"));
    const put = chamadas.find((c) => c.metodo === "PUT" && c.url === "/api/contas-pagar/cp1");
    expect(put?.corpo).toMatchObject({ descricao: "Peças do compressor", categoriaId: "cat1" });
    expect($("[data-painel-editar]")).toBeNull();
    expect(endereco()).toBe("/financeiro/contas-pagar?conta=cp1");
    expect(nav.push).not.toHaveBeenCalledWith("/financeiro/contas-pagar");
    expect(chamadas.filter((c) => c.url === "/api/contas-pagar/cp1/detalhe").length).toBeGreaterThan(lidas);
  });

  it("Mais ▾ › Salvar e informar pagamento: grava e troca o Editar pelo Informar pagamento", async () => {
    await abrirEditar();
    await clicar($("[data-painel-editar] [data-mais-salvar]"));
    await clicar($("[data-menu-acoes] [data-item=salvar-informar]"));
    expect(chamadas.some((c) => c.metodo === "PUT" && c.url === "/api/contas-pagar/cp1")).toBe(true);
    expect($("[data-painel-editar]")).toBeNull();
    expect($("[data-painel-informar=despesa]")).not.toBeNull();
    expect(endereco()).toBe("/financeiro/contas-pagar?conta=cp1&painel=pagar");
  });

  it("Outras ações ▾ › Adicionar boleto abre o mesmo Editar empilhado (com a linha digitável)", async () => {
    await tela();
    await abrirConta();
    await clicar($("[data-outras-acoes]"));
    await clicar($("[data-menu-acoes] [data-item=adicionar-boleto]"));
    expect(endereco()).toBe("/financeiro/contas-pagar?conta=cp1&painel=editar");
    expect($("[data-painel-editar] #boleto")).not.toBeNull();
  });

  it("conta que fechou desde que o detalhe abriu: o motivo do servidor (409) no painel, e o Voltar", async () => {
    respostas["GET /api/contas-pagar/cp1/editar"] = { status: 409, corpo: { erro: "Conta já paga não muda: lance um estorno ou um ajuste." } };
    await abrirEditar();
    expect(txt($("[data-erro-editar]"))).toBe("Conta já paga não muda: lance um estorno ou um ajuste.");
    await clicar($("[data-voltar-editar]"));
    expect($("[data-painel-editar]")).toBeNull();
  });

  it("com alteração, Esc e Voltar perguntam 'Descartar edições?' (CA); Voltar à edição fica, Descartar edições volta ao detalhe", async () => {
    const { Avisos } = await import("@/components/ui/avisos");
    const caixaAvisos = document.createElement("div"); document.body.appendChild(caixaAvisos);
    const rootAvisos = createRoot(caixaAvisos);
    await act(async () => { rootAvisos.render(createElement(Avisos)); });
    try {
      await abrirEditar();
      await clicar($('[data-painel-editar] [data-lapis="Descrição"]'));
      await digitar($("[data-painel-editar] input[value='Peças do compressor']"), "Peças do compressor e filtro");
      await tecla("Escape");
      const pergunta = $("[data-confirmacao]");
      expect(txt(pergunta)).toContain("Descartar edições?");
      expect(txt(pergunta)).toContain("Todas as edições feitas serão perdidas.");
      // Esc na pergunta é o "Voltar à edição": o painel fica, com o que foi digitado
      await tecla("Escape");
      expect($("[data-confirmacao]")).toBeNull();
      expect($("[data-painel-editar] input[value='Peças do compressor e filtro']")).not.toBeNull();
      // Voltar pergunta de novo; Descartar edições volta UM nível (o detalhe), sem gravar
      await clicar($("[data-painel-editar] [data-voltar]"));
      const botoes = [...$("[data-confirmacao]")!.querySelectorAll("button")];
      expect(botoes.map(txt)).toEqual(expect.arrayContaining(["Descartar edições", "Voltar à edição"]));
      await clicar(botoes.find((b) => txt(b) === "Descartar edições")!);
      expect($("[data-painel-editar]")).toBeNull();
      expect($("[data-detalhes-conta=cp1]")).not.toBeNull();
      expect(chamadas.some((c) => c.metodo === "PUT")).toBe(false);
      // Reaberto sem mexer: o Esc fecha direto
      await clicar($("[data-acoes-linha=em-aberto]"));
      await clicar($("[data-menu-acoes] [data-item=editar]"));
      await tecla("Escape");
      expect($("[data-confirmacao]")).toBeNull();
      expect($("[data-painel-editar]")).toBeNull();
    } finally {
      act(() => rootAvisos.unmount()); caixaAvisos.remove();
    }
  });
});

describe("PR C — a conta paga e as linhas do pagamento", () => {
  it("cada pagamento é uma linha: Valor sem os juros, Juros/Multa à parte; a ação principal do rodapé é o recibo", async () => {
    await tela();
    await abrirConta("cp2");
    const pg1 = $("[data-linha-movimento=pg1]")!;
    expect([...pg1.querySelectorAll("[role=cell]")].slice(3, 6).map((c) => txt(c.lastElementChild))).toEqual(["100,00", "5,00", "0,00"]);
    expect(txt(pg1.querySelector("[data-situacao-movimento]"))).toBe("Pago");
    expect($("[data-linha-aberta]")).toBeNull();
    expect($("[data-detalhes-pagar]")).toBeNull();
    expect(txt($("[data-total-recebido] p:last-child"))).toBe("125,00");
    expect($("[data-detalhes-pagar]")).toBeNull();
    expect($("[data-detalhes-recibo]")!.getAttribute("href")).toContain("cp2");
  });

  it("Ações ▾ do pagamento: Estornar abre já com ele escolhido; Baixar comprovante busca o arquivo", async () => {
    await tela();
    await abrirConta("cp2");
    await clicar($("[data-acoes-linha=pg1]"));
    expect(itensDoMenu()).toEqual([["estornar", "Estornar pagamento"], ["comprovante", "Baixar comprovante"]]);
    await clicar($("[data-menu-acoes] [data-item=estornar]"));
    expect($<HTMLInputElement>("[data-opcao-estorno=pg1] input")!.checked).toBe(true);
    expect($<HTMLInputElement>("[data-opcao-estorno=pg0] input")!.checked).toBe(false);
    await tecla("Escape");
    const antes = chamadas.length;
    await clicar($("[data-acoes-linha=pg1]"));
    await clicar($("[data-menu-acoes] [data-item=comprovante]"));
    expect(chamadas.slice(antes).some((c) => c.url === "/api/contas-pagar/cp2/pagamentos")).toBe(true);
    expect(avisos.toast).not.toHaveBeenCalled();
  });
});

describe("PR C — o boleto", () => {
  it("com boleto: o bloco Boleto traz a linha formatada, o código de barras, Copiar e o que a linha diz; sem boleto, nada", async () => {
    respostas["GET /api/contas-pagar/cp1/detalhe"] = { status: 200, corpo: { ...DETALHE, formaPagamento: "BOLETO", linhaDigitavel: "10492006506100010004200997263900989810000021403", codigoBarrasBoleto: "10499898100000214032006561000100040099726390" } };
    await tela();
    await abrirConta();
    const boleto = $("[data-secao=boleto]")!;
    expect(txt(boleto.querySelector("[data-linha-digitavel]"))).toBe("10492.00650 61000.100042 00997.263900 9 89810000021403");
    expect(txt(boleto.querySelector("[data-codigo-barras]"))).toBe("10499898100000214032006561000100040099726390");
    expect([...boleto.querySelectorAll("[data-copiar]")].map((b) => b.getAttribute("data-copiar"))).toEqual(["Copiar linha", "Copiar código"]);
    expect(txt(boleto.querySelector("[data-boleto-info]"))).toBe("Caixa (104) · R$ 214,03 · vence 10/05/2022");
    await tela();
    respostas["GET /api/contas-pagar/cp1/detalhe"] = { status: 200, corpo: DETALHE };
    await abrirConta();
    expect($("[data-secao=boleto]")).toBeNull();
  });
});

describe("PR C — só leitura", () => {
  it("sem Financeiro › fluxo de caixa: sem Informar pagamento, sem Ações na linha em aberto, sem lápis", async () => {
    await tela({}, montarPermissoes({ financeiro: ["visualizar"] }));
    await abrirConta();
    expect($("[data-detalhes-pagar]")).toBeNull();
    expect($("[data-acoes-linha=em-aberto]")).toBeNull();
    expect($("[data-inserir-observacao]")).toBeNull();
    await clicar($("[data-outras-acoes]"));
    expect(itensDoMenu().map(([k]) => k)).toEqual(["historico"]);
  });
});
