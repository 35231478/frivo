// @vitest-environment happy-dom
/**
 * REPETIR LANÇAMENTO — a recorrência DENTRO da conta a pagar, nas telas de verdade (DOM).
 * Não há tela de regras: tudo acontece na própria conta.
 *
 *  - os selos da conta repetida na lista (desktop e celular);
 *  - repetir o lançamento de uma conta que já existe, e cancelar uma conta que se repete (até onde).
 *
 * A Nova despesa com "Repetir" fica em nova-despesa-ui e repetir-lancamento-ui; o alcance do Editar, em editar-despesa-ui.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/financeiro/contas-pagar", useSearchParams: () => new URLSearchParams(),
}));
const avisos = vi.hoisted(() => ({ toasts: [] as { m: string; tipo?: string }[], confirmacoes: [] as { mensagem: string }[], responder: true }));
vi.mock("@/components/ui/avisos", async (original) => ({
  ...(await original<object>()),
  toast: (m: string, tipo?: string) => { avisos.toasts.push({ m, tipo }); },
  confirmar: async (o: { mensagem: string } | string) => {
    avisos.confirmacoes.push(typeof o === "string" ? { mensagem: o } : o);
    return avisos.responder;
  },
}));

let root: Root; let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

beforeAll(async () => {
  await import("@/components/ui/avisos");
  for (const m of [
    () => import("@/components/financeiro/campos-recorrencia"),
    () => import("@/components/financeiro/recorrencia-da-conta"),
    () => import("@/components/financeiro/contas-pagar-view"),
    () => import("@/components/providers/permissoes-provider"),
  ]) await m();
}, 120_000);

beforeEach(() => {
  chamadas.length = 0;
  nav.refresh.mockClear(); nav.push.mockClear();
  avisos.toasts = []; avisos.confirmacoes = []; avisos.responder = true;
  try { localStorage.clear(); } catch { /* sem storage */ }
  respostas = {
    "GET /api/pedidos-compra": { status: 200, corpo: [] },
    "GET /api/tecnicos": { status: 200, corpo: [{ id: "t1", nome: "Carlos Dias" }, { id: "t2", nome: "Ana Prado" }] },
    "GET /api/cadastros/fornecedores": { status: 200, corpo: [{ id: "f1", nome: "Imobiliária Centro", ativo: true }] },
    "GET /api/cadastros/categorias-financeiras": { status: 200, corpo: [{ id: "cat1", nome: "Aluguel", cor: "#888", ativo: true }] },
    "GET /api/cadastros/centros-custo": { status: 200, corpo: [] },
    "POST /api/contas-pagar/recorrencias": { status: 201, corpo: { id: "r1", contasGeradas: 12 } },
    "POST /api/contas-pagar": { status: 201, corpo: { id: "cp9", numero: "CP-9" } },
    "PUT /api/contas-pagar/": { status: 200, corpo: { numero: "CP-1", alcancadas: 4 } },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url: String(url), metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const chave = Object.keys(respostas)
      .filter((k) => { const [m, u] = k.split(" "); return m === metodo && String(url).startsWith(u); })
      .sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const texto = (el: Element | null = document.body) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const clicar = async (sel: string) => { const el = $(sel); expect(el, sel).toBeTruthy(); await act(async () => { el!.click(); }); await esperar(); };
const digitar = async (sel: string, valor: string) => {
  const el = $(sel) as HTMLInputElement; expect(el, sel).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, valor); el.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
};
const botao = (rotulo: string) => $$("button").find((b) => texto(b) === rotulo) ?? null;
const clicarBotao = async (rotulo: string) => {
  const b = botao(rotulo); expect(b, rotulo).toBeTruthy();
  await act(async () => { b!.click(); }); await esperar();
};
const enviados = (metodo: string, parte: string) => chamadas.filter((c) => c.metodo === metodo && c.url.includes(parte));
const toasts = () => avisos.toasts.map((t) => t.m.replace(/ /g, " "));

async function montar(el: React.ReactElement, permissoes: Permissoes = permissoesTotais()) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: el })); });
  await esperar();
}

/* ───────── Os selos na lista de contas a pagar ───────── */

describe("Selos na lista de contas a pagar", () => {
  const conta = {
    id: "cp1", numero: "CP-1", descricao: "Aluguel do galpão — nov/2026",
    valorTotal: 2500, valorPago: 0, saldoRestante: 2500, dataVencimento: "2026-11-10T00:00:00.000Z", status: "PENDENTE",
    categoriaId: null, categoria: null, centroCusto: null,
    fornecedor: { id: "f1", nome: "Imobiliária Centro", documento: null, ativo: true, semCadastro: false },
    temBoleto: false, notaCompra: null, pedidoCompra: null,
    recorrenciaId: "r1", refAno: 2026, refMes: 11, valorEstimado: true,
  };
  const zero = { v: 0, q: 0 };

  const abrir = async () => {
    const { ContasPagarView } = await import("@/components/financeiro/contas-pagar-view");
    await montar(createElement(ContasPagarView, {
      contas: [conta as never], resumo: { VENCIDO: zero, VENCE_HOJE: zero, A_VENCER: zero, PAGO: zero, TOTAL: zero } as never,
      periodo: { tipo: "mes", rotulo: "Novembro de 2026" } as never,
      filtros: { fornecedor: "", card: "", status: "", fornecedorId: "", categoria: "", centro: "", origem: "" },
      categorias: [], centros: [], fornecedores: [],
      total: 1, pagina: 1, porPagina: 50, totalFiltrado: 2500, totalAberto: 2500, podeImportarNf: false,
    }));
  };

  it("os dois selos aparecem na linha do desktop e no cartão do celular", async () => {
    await abrir();
    const naTabela = $("[data-linha-conta='cp1'] [data-selo-recorrente]");
    const noCartao = $("[data-cartao-conta='cp1'] [data-selo-recorrente]");
    expect(naTabela, "desktop").toBeTruthy();
    expect(noCartao, "celular").toBeTruthy();
    expect($$("[data-selo-estimado]").length).toBe(2);
  });

  it("o selo é texto, nunca link: no cartão ele fica DENTRO do link da conta, e <a> dentro de <a> quebra a hidratação", async () => {
    await abrir();
    // o cartão inteiro já abre a conta (PR C: um botão que abre o painel do detalhe)
    expect($("[data-cartao-conta='cp1'] button[aria-label^='Ver detalhes']")).toBeTruthy();
    expect($("[data-cartao-conta='cp1'] [data-selo-recorrente]")!.tagName).toBe("SPAN");
    expect($("[data-cartao-conta='cp1'] button [data-selo-recorrente] a")).toBeFalsy();
    // no desktop também: a repetição se ajusta dentro da própria conta, não há tela para onde ir
    expect($("[data-linha-conta='cp1'] [data-selo-recorrente]")!.tagName).toBe("SPAN");
    expect($("[data-ir-recorrentes]"), "não existe tela de regras").toBeFalsy();
  });

  it("a conta repetida aparece marcada nas duas versões, e a avulsa não", async () => {
    await abrir();
    expect($$("[data-selo-recorrente]")).toHaveLength(2); // linha do desktop + cartão do celular
    // P6: o ícone de repetição na frente do "N/M" (a palavra "recorrente" saiu); o que é fica no título
    expect(texto($("[data-linha-conta='cp1']"))).not.toContain("recorrente");
    expect($("[data-linha-conta='cp1'] [data-selo-recorrente]")!.getAttribute("title")).toContain("se repete");
  });
});

/* ───────── Tornar uma conta avulsa em recorrente ───────── */

describe("Repetir o lançamento de uma conta que já existe", () => {
  const conta = { id: "cp9", numero: "CP-9", fornecedor: "Imobiliária Centro", valorTotal: 1200, valorPago: 0, saldoRestante: 1200, status: "PENDENTE", descricao: "Aluguel", dataVencimento: "2026-11-10T00:00:00.000Z" };

  it("o menu oferece para a avulsa e NÃO para a que já é de uma regra", async () => {
    const { ContaPagarAcoes } = await import("@/components/financeiro/conta-pagar-acoes");
    await montar(createElement(ContaPagarAcoes, { conta }));
    await clicar("button[aria-label^='Ações']");
    // P6: o nome do Conta Azul no ⋮, "Repetir lançamento" (o formulário continua com "Repetir esta conta")
    expect(texto($("[role=menu]") ?? document.body)).toContain("Repetir lançamento");

    act(() => root.unmount()); caixa.remove(); document.body.innerHTML = "";
    await montar(createElement(ContaPagarAcoes, { conta: { ...conta, recorrenciaId: "r1" } }));
    await clicar("button[aria-label^='Ações']");
    // a que já se repete não oferece de novo, e não há tela de regras para onde mandar
    expect(texto($("[role=menu]") ?? document.body)).not.toContain("Repetir lançamento");
  });

  it("a conta não é recriada: o diálogo diz isso e a rota recebe a regra", async () => {
    const { ContaPagarAcoes } = await import("@/components/financeiro/conta-pagar-acoes");
    await montar(createElement(ContaPagarAcoes, { conta }));
    await clicar("button[aria-label^='Ações']");
    await clicarBotao("Repetir lançamento");
    // FIN-09b: a frase curta à vista; "mesmo número, mesmos pagamentos…" na (i), que fica no DOM fechada
    expect(texto($("[data-aviso-tornar]"))).toContain("As próximas são criadas a partir da conta");
    expect(document.body.textContent).toContain("mesmo número, mesmos pagamentos, mesmo histórico");
    // a descrição e o valor da conta já viajam com ela (a prévia mostra os dois)
    await clicar("[data-abrir-previa]");
    const primeira = texto($("[data-previa-linha]"));
    expect(primeira).toContain("Aluguel \u2014");
    expect(primeira.replace(/\u00a0/g, " ")).toContain("R$ 1.200,00");

    respostas["POST /api/contas-pagar/cp9/tornar-recorrente"] = { status: 201, corpo: { ok: true, regra: { id: "r9" } } };
    await clicar("[data-confirmar-recorrencia]");
    const [pedido] = enviados("POST", "/tornar-recorrente");
    expect(pedido.corpo).toMatchObject({ descricao: "Aluguel", valor: 1200, passoMeses: 1, diaVencimento: 10 });
    expect(toasts().at(-1)).toBe("Conta CP-9 agora se repete. As próximas já estão abertas.");
    expect(nav.refresh).toHaveBeenCalled();
  });

  it("quem não pode mexer em dinheiro não vê a opção", async () => {
    const { ContaPagarAcoes } = await import("@/components/financeiro/conta-pagar-acoes");
    await montar(createElement(ContaPagarAcoes, { conta }), { financeiro: { visualizar: true } } as Permissoes);
    await clicar("button[aria-label^='Ações']");
    expect(texto($("[role=menu]") ?? document.body)).not.toContain("Repetir lançamento");
  });

  it("cancelar uma conta que se repete pergunta ATÉ ONDE, e 'esta e as próximas' encerra a repetição", async () => {
    const { ContaPagarAcoes } = await import("@/components/financeiro/conta-pagar-acoes");
    await montar(createElement(ContaPagarAcoes, { conta: { ...conta, recorrenciaId: "r1" } }));
    await clicar("button[aria-label^='Ações']");
    await clicarBotao("Cancelar lançamento");
    expect($("[data-cancelar-alcance]"), "não é 'tem certeza': é até onde").toBeTruthy();
    expect($$("[data-escopo-cancelar]")).toHaveLength(2);
    expect(avisos.confirmacoes, "a confirmação da casa não entra aqui").toEqual([]);

    respostas["POST /api/contas-pagar/recorrencias/r1/acao"] = { status: 200, corpo: { ok: true, canceladas: 3 } };
    await clicar("[data-escopo-cancelar='ESTA_E_PROXIMAS'] input");
    // D12 (05/12): o motivo é pedido e vai junto (fica na conta)
    await digitar("[data-motivo-cancelamento]", "Mudamos de galpão");
    await clicar("[data-confirmar-cancelar]");
    // um pedido só: o servidor cancela a conta escolhida e as seguintes a ela
    expect(enviados("POST", "/recorrencias/r1/acao").map((c) => c.corpo)).toEqual([
      { acao: "ENCERRAR", contaId: "cp9", motivoCancelamento: "Mudamos de galpão", motivo: "Encerrada ao cancelar a conta CP-9." },
    ]);
    expect(enviados("POST", "/cp9/pular")).toHaveLength(0);
    expect(toasts().at(-1)).toBe("Conta CP-9 cancelada e repetição encerrada.");
  });

  it("'só esta ocorrência' cancela o mês e NÃO encerra a repetição", async () => {
    const { ContaPagarAcoes } = await import("@/components/financeiro/conta-pagar-acoes");
    await montar(createElement(ContaPagarAcoes, { conta: { ...conta, recorrenciaId: "r1" } }));
    await clicar("button[aria-label^='Ações']");
    await clicarBotao("Cancelar lançamento");
    respostas["POST /api/contas-pagar/cp9/pular"] = { status: 200, corpo: { ok: true } };
    await digitar("[data-motivo-cancelamento]", "Mês sem uso do galpão");
    await clicar("[data-confirmar-cancelar]");
    expect(enviados("POST", "/acao"), "a regra não é encerrada").toHaveLength(0);
    expect(enviados("POST", "/cp9/pular")).toHaveLength(1);
    expect(toasts().at(-1)).toBe("Conta CP-9 cancelada. As próximas continuam.");
  });
});
