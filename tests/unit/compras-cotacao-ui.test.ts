// @vitest-environment happy-dom
/**
 * Frente F, item 3: as telas da COTAÇÃO num DOM de verdade, com a API simulada.
 *  - a seção do pedido: pedir a fornecedores (só os que ainda não têm cotação), a comparação com o menor preço de cada
 *    item e o menor total em destaque, escolher (confirma e chama a API), digitar a resposta;
 *  - quem só vê: a comparação sem botões;
 *  - a resposta do fornecedor no link: o total enquanto digita, "Não tenho", o envio e o "Proposta recebida".
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh, back: () => {} }),
  usePathname: () => "/compras/pedidos/pc1", useSearchParams: () => new URLSearchParams(),
}));
const toast = vi.fn();
const confirmarMock = vi.fn(async () => true);
vi.mock("@/components/ui/avisos", async (original) => ({ ...(await original<object>()), toast: (...a: unknown[]) => toast(...a), confirmar: (...a: unknown[]) => confirmarMock(...(a as [])) }));

let root: Root; let caixa: HTMLDivElement;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
let respostas: Record<string, { status: number; corpo: unknown }> = {};

const ITENS = [{ id: "it1", descricao: "Gás R410A", quantidade: 2, unidade: "kg" }, { id: "it2", descricao: "Filtro", quantidade: 3, unidade: "un" }];
const cot = (id: string, nome: string, situacao: string, precos: [number | null, number | null], extra: Record<string, unknown> = {}) => ({
  id, situacao, token: `tok-${id}`, fornecedor: { id: `f${id}`, nome, email: null, telefone: id === "A" ? "11999990000" : null },
  prazoEntregaDias: 3, validadeEm: null, frete: null, condicaoPagamento: null, observacao: null, respondidaEm: situacao === "AGUARDANDO" ? null : "2027-01-02T10:00:00Z",
  digitada: false, escolhidaEm: null,
  precos: ITENS.map((i, k) => ({ pedidoItemId: i.id, valorUnitario: precos[k], disponivel: precos[k] != null || situacao === "AGUARDANDO", observacao: null })),
  total: 0, cobertos: 0, completa: false, ...extra,
});
const DADOS = {
  itens: ITENS,
  cotacoes: [
    cot("A", "Frio Sul", "RESPONDIDA", [55, 8], { total: 134, cobertos: 2, completa: true }),
    cot("B", "Gelo Norte", "RESPONDIDA", [50, null], { total: 100, cobertos: 1 }),
    cot("C", "Terceiro", "AGUARDANDO", [null, null]),
  ],
  menorPorItem: { it1: ["B"], it2: ["A"] }, melhor: "A",
};
const FORNECEDORES = [
  { id: "fA", nome: "Frio Sul", telefone: null, email: null },
  { id: "fD", nome: "Distribuidora Leste", telefone: "1133", email: "d@x" },
  { id: "fE", nome: "Eletro Oeste", telefone: null, email: null },
];

beforeAll(async () => { await import("@/components/compras/cotacoes-pedido"); await import("@/components/compras/resposta-cotacao-publica"); }, 120_000);

beforeEach(() => {
  chamadas.length = 0; refresh.mockClear(); toast.mockClear(); confirmarMock.mockClear(); respostas = {};
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = init.method ?? "GET";
    chamadas.push({ url: String(url), metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const r = respostas[`${metodo} ${url}`] ?? (metodo === "GET" ? { status: 200, corpo: DADOS } : { status: 200, corpo: { ok: true } });
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
});

afterEach(async () => {
  await act(async () => root.unmount());
  caixa.remove();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const $$ = (s: string) => [...document.querySelectorAll(s)];
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };
async function digitar(sel: string, valor: string) {
  const el = $<HTMLInputElement>(sel)!;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => { setter.call(el, valor); el.dispatchEvent(new Event("input", { bubbles: true })); });
}

async function montarSecao(podeCotar = true, inicial: unknown = DADOS) {
  const { CotacoesPedido } = await import("@/components/compras/cotacoes-pedido");
  await act(async () => { root.render(createElement(CotacoesPedido, { pedidoId: "pc1", numero: "PCI-2027-0001", empresa: "Clima Teste", prazo: null, inicial: inicial as any, podeCotar, encerrado: false, fornecedores: FORNECEDORES })); });
}

describe("Cotações do pedido", () => {
  it("a comparação: o menor preço de cada item e o menor total em destaque; a aguardando fica fora da tabela", async () => {
    await montarSecao();
    expect($$("[data-cotacao]")).toHaveLength(3);
    expect($('[data-preco-comparado="it1:B"]')!.hasAttribute("data-menor")).toBe(true);
    expect($('[data-preco-comparado="it2:A"]')!.hasAttribute("data-menor")).toBe(true);
    expect($('[data-preco-comparado="it1:A"]')!.hasAttribute("data-menor")).toBe(false);
    expect($('[data-preco-comparado="it2:B"]')!.textContent).toBe("Não tem");
    expect($('[data-cotacao="A"] [data-menor-total]')).toBeTruthy();
    expect($('[data-preco-comparado="it1:C"]')).toBeNull();
    expect($('[data-total-cotacao="A"]')!.textContent).toContain("134");
  });

  it("pedir cotação: só os fornecedores sem cotação; sem escolher avisa; com dois, POST e recarrega", async () => {
    await montarSecao();
    await clicar($("[data-pedir-cotacao]"));
    const ids = $$("[data-fornecedor-cotacao]").map((e) => e.getAttribute("data-fornecedor-cotacao"));
    expect(ids).toEqual(["fD", "fE"]);
    await digitar("[data-busca-fornecedor-cotacao]", "leste");
    expect($$("[data-fornecedor-cotacao]").map((e) => e.getAttribute("data-fornecedor-cotacao"))).toEqual(["fD"]);
    await digitar("[data-busca-fornecedor-cotacao]", "");
    await clicar($("[data-confirmar-pedir-cotacao]"));
    expect($("[data-erro-pedir-cotacao]")!.textContent).toMatch(/pelo menos um/);
    expect(chamadas.filter((c) => c.metodo === "POST")).toHaveLength(0);
    respostas["POST /api/pedidos-compra/pc1/cotacoes"] = { status: 201, corpo: { criadas: 2, jaTinham: 0 } };
    await clicar($('[data-fornecedor-cotacao="fD"]'));
    await clicar($('[data-fornecedor-cotacao="fE"]'));
    await clicar($("[data-confirmar-pedir-cotacao]"));
    expect(chamadas.find((c) => c.metodo === "POST")!.corpo).toEqual({ fornecedorIds: ["fD", "fE"] });
    expect(toast.mock.calls[0][0]).toMatch(/2 fornecedores/);
    expect(chamadas.some((c) => c.metodo === "GET" && c.url === "/api/pedidos-compra/pc1/cotacoes")).toBe(true);
    expect(refresh).toHaveBeenCalled();
  });

  it("o escolhido desistiu: a descartada que respondeu ainda pode ser escolhida; a que não respondeu volta em Pedir cotação", async () => {
    await montarSecao(true, { ...DADOS, cotacoes: [
      cot("A", "Frio Sul", "ESCOLHIDA", [55, 8], { total: 154, frete: 20 }), cot("B", "Gelo Norte", "DESCARTADA", [50, 9], { total: 127 }),
      cot("D", "Distribuidora Leste", "DESCARTADA", [null, null], { respondidaEm: null }),
    ] });
    expect($('[data-cotacao="B"]')).toBeNull();
    await clicar($("[data-ver-descartadas]"));
    expect($('[data-cotacao="D"]')!.textContent).toContain("Ainda sem resposta");
    expect($('[data-cotacao="D"] [data-acoes-cotacao]')).toBeNull();
    // Na descartada, só Escolher: o link dela está fechado
    expect($$('[data-cotacao="B"] [data-acoes-cotacao] button')).toHaveLength(1);
    await clicar($('[data-cotacao="B"] [data-escolher-cotacao]'));
    expect(chamadas.find((c) => c.metodo === "POST")!.url).toBe("/api/pedidos-compra/pc1/cotacoes/B/escolher");
    await clicar($("[data-pedir-cotacao]"));
    expect($$("[data-fornecedor-cotacao]").map((e) => e.getAttribute("data-fornecedor-cotacao"))).toEqual(["fD", "fE"]);
  });

  it("escolher: pergunta, chama a API e avisa; o erro da API vira aviso", async () => {
    await montarSecao();
    expect($('[data-cotacao="C"] [data-escolher-cotacao]')).toBeNull();
    await clicar($('[data-cotacao="A"] [data-escolher-cotacao]'));
    expect(confirmarMock).toHaveBeenCalled();
    expect(chamadas.find((c) => c.metodo === "POST")!.url).toBe("/api/pedidos-compra/pc1/cotacoes/A/escolher");
    expect(toast.mock.calls.at(-1)![0]).toMatch(/Frio Sul escolhido/);
    respostas["POST /api/pedidos-compra/pc1/cotacoes/B/escolher"] = { status: 409, corpo: { erro: "Pedido encerrado." } };
    await clicar($('[data-cotacao="B"] [data-escolher-cotacao]'));
    expect(toast.mock.calls.at(-1)).toEqual(["Pedido encerrado.", "erro"]);
  });

  it("digitar a resposta do fornecedor que ainda não respondeu: POST com os números", async () => {
    await montarSecao();
    await clicar($('[data-cotacao="C"] [data-digitar-cotacao]'));
    await digitar('[data-preco-item="it1"]', "47,90");
    await clicar($('[data-sem-item="it2"]'));
    await digitar("[data-frete-cotacao]", "15");
    expect($("[data-total-resposta]")!.textContent).toContain("110,80");
    await act(async () => { $<HTMLFormElement>("[data-form-resposta-cotacao]")!.requestSubmit(); });
    const post = chamadas.find((c) => c.metodo === "POST")!;
    expect(post.url).toBe("/api/pedidos-compra/pc1/cotacoes/C/resposta");
    expect(post.corpo.precos).toEqual([{ pedidoItemId: "it1", valorUnitario: 47.9, disponivel: true }, { pedidoItemId: "it2", valorUnitario: null, disponivel: false }]);
    expect(post.corpo.frete).toBe(15);
    expect(toast.mock.calls.at(-1)![0]).toMatch(/Resposta de Terceiro salva/);
  });

  it("quem só vê o pedido: a comparação sem nenhum botão de ação", async () => {
    await montarSecao(false);
    expect($("[data-comparacao-cotacoes]")).toBeTruthy();
    expect($("[data-pedir-cotacao]")).toBeNull();
    expect($$("[data-acoes-cotacao]")).toHaveLength(0);
  });
});

describe("Resposta do fornecedor pelo link", () => {
  async function montar(fechada = false, situacao = "AGUARDANDO") {
    const { RespostaCotacaoPublica } = await import("@/components/compras/resposta-cotacao-publica");
    await act(async () => { root.render(createElement(RespostaCotacaoPublica, { token: "tok-C", empresa: "Clima Teste", itens: ITENS, cotacao: cot("C", "Terceiro", situacao, [null, null]) as any, fechada, contato: "1133334444" })); });
  }

  it("sem nenhum preço avisa; valor inválido avisa; com preço envia e mostra Proposta recebida; dá para mudar", async () => {
    await montar();
    await act(async () => { $<HTMLFormElement>("[data-form-resposta-cotacao]")!.requestSubmit(); });
    expect($("[data-erro-resposta]")!.textContent).toMatch(/pelo menos um/);
    await digitar('[data-preco-item="it1"]', "abc");
    await act(async () => { $<HTMLFormElement>("[data-form-resposta-cotacao]")!.requestSubmit(); });
    expect($("[data-erro-resposta]")!.textContent).toMatch(/12,50/);
    expect(chamadas).toHaveLength(0);
    await digitar('[data-preco-item="it1"]', "1.250,00");
    await digitar('[data-preco-item="it2"]', "9");
    await digitar("[data-respondente-cotacao]", "Carlos");
    // Válida até: o campo de data do sistema (dd/mm/aaaa), não o do navegador
    expect($<HTMLInputElement>("[data-validade-cotacao] input[data-input-data]")!.placeholder).toBe("dd/mm/aaaa");
    await digitar("[data-validade-cotacao] input[data-input-data]", "15/01/2027");
    expect($("[data-total-resposta]")!.textContent).toContain("2.527,00");
    await act(async () => { $<HTMLFormElement>("[data-form-resposta-cotacao]")!.requestSubmit(); });
    expect(chamadas[0].url).toBe("/api/publico/cotacoes/tok-C");
    expect(chamadas[0].corpo).toMatchObject({ respondente: "Carlos", validadeEm: "2027-01-15", precos: [{ pedidoItemId: "it1", valorUnitario: 1250, disponivel: true }, { pedidoItemId: "it2", valorUnitario: 9, disponivel: true }] });
    expect($("[data-cotacao-enviada]")).toBeTruthy();
    await clicar($("[data-mudar-resposta]"));
    expect($<HTMLInputElement>('[data-preco-item="it1"]')!.value).toBe("1250");
  });

  it("a escolhida fica só para ver, com o agradecimento", async () => {
    await montar(true, "ESCOLHIDA");
    expect($("[data-form-resposta-cotacao]")).toBeNull();
    expect($("[data-cotacao-fechada]")!.textContent).toContain("escolheu esta proposta");
  });
});
