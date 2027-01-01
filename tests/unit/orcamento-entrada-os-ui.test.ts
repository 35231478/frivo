// @vitest-environment happy-dom
/**
 * ENTRADA (01/01), dois acertos: a forma "Entrada + saldo na entrega/conclusão" abre a Entrada (e o cliente lê uma
 * condição só), e o orçamento feito dentro da OS usa o mesmo bloco de pagamento, com a entrada indo no salvar.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const rota = vi.hoisted(() => ({ replace: [] as string[] }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: (u: string) => { rota.replace.push(u); }, back: vi.fn() }),
  usePathname: () => "/orcamentos/novo", useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const foiPara: string[] = [];

const BASE = {
  clientes: [{ id: "c1", nome: "Hospital Santa Clara Ltda", nomeFantasia: "Hospital Santa Clara", email: "compras@hospital.exemplo" }],
  catalogoServicos: [{ id: "s1", nome: "Limpeza de split", descricao: null, unidade: "UN", valorPadrao: 500 }],
  catalogoProdutos: [], tecnicos: [], termoTemplates: [],
};

beforeAll(async () => {
  await Promise.all([import("@/components/forms/orcamento-form"), import("@/components/providers/permissoes-provider")]);
}, 120_000);

beforeEach(() => {
  chamadas.length = 0; foiPara.length = 0; rota.replace.length = 0;
  sessionStorage.clear();
  respostas = {
    "GET /api/clientes/c1/tabela-preco": { status: 200, corpo: null },
    "POST /api/orcamentos": { status: 201, corpo: { id: "o1" } },
    "POST /api/orcamentos/o1/enviar": { status: 200, corpo: { emailEnviado: true, para: "compras@hospital.exemplo" } },
  };
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: metodo === "GET" ? [] : {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
  vi.spyOn(window.location, "assign").mockImplementation((u: string | URL) => { foiPara.push(String(u)); });
  vi.spyOn(window.location, "replace").mockImplementation((u: string | URL) => { foiPara.push(String(u)); });
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); document.body.innerHTML = ""; });

async function montar(props: Record<string, unknown> = {}, permissoes = permissoesTotais()) {
  const [{ OrcamentoForm }, { PermissoesProvider }] = await Promise.all([import("@/components/forms/orcamento-form"), import("@/components/providers/permissoes-provider")]);
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(OrcamentoForm as any, { mode: "novo", clienteIdInicial: "c1", ...BASE, ...props }) }));
  });
  await esperar();
}
const esperar = () => act(async () => { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 40)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = <T extends Element = HTMLElement>(sel: string) => [...document.querySelectorAll(sel)] as T[];
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null | undefined, v: string) {
  expect(el).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await esperar();
}
async function escolher(el: HTMLSelectElement | null, v: string) {
  expect(el).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar();
}
async function adicionarServico() {
  // A venda nova abre só com descrição e valor: os itens aparecem ao ligar Detalhar itens
  if (!$("[data-itens-da-venda]")) await clicar($("[data-detalhar-itens] [role=switch]"));
  await digitar($("input[placeholder='Pesquisar serviço ou produto por nome ou código...']"), "Limpe");
  await clicar($$("button").find((b) => b.textContent?.includes("Limpeza de split")));
}
const salvar = async () => { await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }); await esperar(); await esperar(); };
const postOrcamento = () => chamadas.find((c) => c.metodo === "POST" && c.url === "/api/orcamentos")?.corpo;

const daOs = { embutido: { osId: "os1", onSalvo: vi.fn(), onCancelar: vi.fn() } };
const forma = () => $<HTMLSelectElement>("[data-forma-pagamento-opcao]")!;
const entrada = () => $("[data-entrada]");
const ANTIGO = { nome: "x", clienteId: "c1", tipo: "COMUM", formaPagamento: "Entrada + saldo na entrega/conclusão", servicos: [], produtos: [], ordensServicoIds: [] };

describe("a forma Entrada + saldo", () => {
  it("escolher abre a Entrada, e sem o percentual não salva", async () => {
    await montar();
    await adicionarServico();
    expect(entrada()).toBeNull();
    await escolher(forma(), "ENTRADA_SALDO");
    expect(entrada()).toBeTruthy();
    await salvar();
    expect(postOrcamento()).toBeUndefined();
    expect(document.body.textContent).toContain("Informe o percentual da entrada.");
    await digitar($("[data-entrada] [data-desconto-valor]"), "30");
    await salvar();
    expect(postOrcamento().parcelasPlano.map((p: any) => p.valor)).toEqual([150, 350]);
    expect(postOrcamento().parcelasPlano[0].entrada).toEqual({ tipo: "PERCENTUAL", valor: 30 });
  });
  it("sem a entrada, a forma sai junto; trocar a forma deixa a entrada", async () => {
    await montar();
    await escolher(forma(), "ENTRADA_SALDO");
    await clicar($("[data-tirar-entrada]"));
    expect(forma().value).toBe("");
    await escolher(forma(), "ENTRADA_SALDO");
    await escolher(forma(), "PIX");
    expect(entrada()).toBeTruthy();
    await clicar($("[data-tirar-entrada]"));
    expect(forma().value).toBe("PIX");
  });
  it("a cópia de um orçamento antigo com essa forma já abre com a Entrada", async () => {
    await montar({ inicial: ANTIGO, copiaDe: { id: "o0", codigo: "ORC-1" } });
    expect(entrada()).toBeTruthy();
  });
  it("editar o orçamento antigo não muda nada", async () => {
    await montar({ mode: "editar", orcamentoId: "o0", inicial: { ...ANTIGO, id: "o0", codigo: "ORC-1" } });
    expect(forma().value).toBe("ENTRADA_SALDO");
    expect(entrada()).toBeNull();
  });
});

describe("o orçamento feito dentro da OS", () => {
  it("tem o mesmo pagamento, com a entrada no salvar; sem a conta bancária e sem as observações da venda", async () => {
    await montar(daOs);
    await adicionarServico();
    expect($$("[data-pagamento-venda]")).toHaveLength(1);
    expect($$("[data-parcelas-orcamento]")).toHaveLength(1);
    expect($("[name=contaBancariaId]")).toBeNull();
    expect($("[data-observacao-pagamento]")).toBeNull();
    await clicar($("[data-por-entrada]"));
    await digitar($("[data-entrada] [data-desconto-valor]"), "40");
    await escolher($("[data-parcelas-orcamento]"), "2");
    await salvar();
    const c = postOrcamento();
    expect(c.parcelasPlano.map((p: any) => p.valor)).toEqual([200, 150, 150]);
    expect(c.ordensServicoIds).toEqual(["os1"]);
    expect(c.dataVenda).toBeUndefined();
  });
  it("sem entrada e sem vencimento, vai como sempre: a cobrança conta da aprovação", async () => {
    await montar(daOs);
    await adicionarServico();
    await escolher($("[data-parcelas-orcamento]"), "3");
    await salvar();
    expect(postOrcamento()).toMatchObject({ parcelas: 3, parcelasPlano: null });
  });
});
