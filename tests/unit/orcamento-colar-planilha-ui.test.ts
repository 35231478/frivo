// @vitest-environment happy-dom
/**
 * Colar itens de planilha no orçamento, num DOM de verdade: a janela confere as colunas, os preços e os grupos antes de
 * entrar; o que tem erro fica de fora com o motivo; o preço travado da tabela do cliente não muda. Dados fictícios.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: () => {}, back: nav.back }),
  usePathname: () => "/orcamentos/novo", useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
let caixa: HTMLDivElement;
let respostas: Record<string, { status: number; corpo: unknown }>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];

const BASE = {
  clientes: [{ id: "c1", nome: "Hospital Santa Clara Ltda", nomeFantasia: "Hospital Santa Clara" }],
  catalogoServicos: [{ id: "s1", nome: "Limpeza de split", descricao: null, unidade: "UN", valorPadrao: 500 }],
  catalogoProdutos: [{ id: "p1", nome: "Capacitor 35uF", descricao: null, unidade: "UN", valorPadrao: 50 }],
  tecnicos: [], termoTemplates: [], clienteIdInicial: "c1",
};

beforeAll(async () => {
  await Promise.all([import("@/components/forms/orcamento-form"), import("@/components/providers/permissoes-provider")]);
}, 120_000);

beforeEach(() => {
  chamadas.length = 0;
  respostas = { "GET /api/clientes/c1/tabela-preco": { status: 200, corpo: null }, "POST /api/orcamentos": { status: 201, corpo: { id: "o1" } } };
  vi.stubGlobal("confirm", vi.fn(() => true));
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const corpo = init.body ? JSON.parse(String(init.body)) : null;
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo });
    const chave = Object.keys(respostas).filter((k) => { const [m, u] = k.split(" "); return m === metodo && url.startsWith(u); }).sort((a, b) => b.length - a.length)[0];
    const r = chave ? respostas[chave] : { status: 200, corpo: metodo === "GET" ? [] : {} };
    return new Response(JSON.stringify(r.corpo), { status: r.status, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

async function montar(props: Record<string, unknown> = {}, permissoes = permissoesTotais()) {
  const [{ OrcamentoForm }, { PermissoesProvider }] = await Promise.all([import("@/components/forms/orcamento-form"), import("@/components/providers/permissoes-provider")]);
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(OrcamentoForm as any, { mode: "novo", ...BASE, ...props }) }));
  });
  await esperar();
}
const esperar = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = <T extends Element = HTMLElement>(sel: string) => [...document.querySelectorAll(sel)] as T[];
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const botao = (texto: string) => $$<HTMLButtonElement>("button").find((b) => b.textContent?.trim() === texto);
async function digitar(el: Element | null | undefined, v: string) {
  expect(el).toBeTruthy();
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await esperar();
}
async function escolherOpcao(sel: Element | null | undefined, v: string) {
  expect(sel).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(sel, v);
    sel!.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await esperar();
}
async function adicionar(busca: string, nome: string) {
  await digitar($(`input[placeholder='${busca}']`), nome.slice(0, 5));
  await clicar($$("button").find((b) => b.textContent?.includes(nome)));
}
const linhas = () => $$("[data-item-linha]");
const campo = (linha: Element, c: string) => linha.querySelector<HTMLInputElement>(`[data-campo='${c}']`)!;
const valor = (dado: string) => $(`[data-valor='${dado}']`)?.textContent?.replace(/\s/g, " ");
async function salvar() {
  await digitar($("input[data-nome-orcamento]"), "Corretiva UTI");
  await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  await esperar();
  return chamadas.find((c) => c.metodo === "POST" && c.url === "/api/orcamentos")?.corpo;
}


const BUSCA = "Pesquisar serviço ou produto por nome ou código...";
const titulos = () => $$("[data-titulo-grupo]").map((t) => [t.getAttribute("data-titulo-grupo"), t.querySelector<HTMLInputElement>("input")?.value ?? "Sem pavimento", t.querySelector("[data-subtotal-do-grupo]")?.textContent?.replace(/\s/g, " ")]);
const nomesNaTela = () => linhas().map((l) => l.querySelector<HTMLInputElement>("[aria-label='Descrição do item']")!.value);
async function renomear(de: string, para: string) {
  const i = $$<HTMLInputElement>("[data-nome-do-grupo]").find((x) => x.value === de);
  await digitar(i, para);
  await act(async () => { i!.focus(); i!.blur(); i!.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
  await esperar();
}


const PLANILHA = ["Pavimento\tDescrição\tQtd\tValor unitário", "Térreo\tLimpeza de split\t3\t450,00", "Térreo\tTubo de cobre\t100\t12,345", "1º pavimento\tCapacitor 35uF\tdois\t50", "1º pavimento\tCapacitor 35uF\t2\t"].join("\n");
const colarNaBusca = async (texto: string) => {
  const campoBusca = $(`input[placeholder='${BUSCA}']`)!;
  await act(async () => { campoBusca.dispatchEvent(Object.assign(new Event("paste", { bubbles: true, cancelable: true }), { clipboardData: { getData: () => texto } })); });
  await esperar();
};
const texto = (s: string) => $(s)?.textContent?.replace(/\s+/g, " ").trim();

describe("colar de planilha", () => {
  it("cola na busca, mostra o que entra e o que não entra, e adiciona com pavimento e preço da planilha", async () => {
    await montar();
    await colarNaBusca(PLANILHA);
    expect($$("[data-coluna-colada]").map((x) => (x as HTMLSelectElement).value)).toEqual(["capitulo", "descricao", "quantidade", "valorUnitario"]);
    expect(texto("[data-erros-colados]")).toBe('1 linha não entraLinha 4: Quantidade inválida: "dois".');
    expect(texto("[data-total-colado]")).toBe("R$ 2.684,50");
    expect(linhas()).toHaveLength(0);
    await clicar($("[data-adicionar-colados]"));
    expect($("[data-colar-planilha]")).toBeNull();
    expect(titulos()).toEqual([["pavimento", "Térreo", "R$ 2.584,50"], ["pavimento", "1º pavimento", "R$ 100,00"]]);
    const corpo = await salvar();
    expect(corpo.servicos.map((x: any) => [x.catalogoId ?? null, x.descricao, x.quantidade, x.valorUnitario, x.pavimento])).toEqual([["s1", "Limpeza de split", 3, 450, "Térreo"], [null, "Tubo de cobre", 100, 12.35, "Térreo"]]);
    expect(corpo.servicos[1].valorTotal).toBe(1234.5);
    expect(corpo.produtos).toMatchObject([{ catalogoId: "p1", quantidade: 2, valorUnitario: 50, pavimento: "1º pavimento" }]);
  });

  it("sem separar por pavimento, entra como lista simples; texto comum na busca não abre a janela", async () => {
    await montar();
    await colarNaBusca("capacitor");
    expect($("[data-colar-planilha]")).toBeNull();
    await clicar($("[data-colar-de-planilha]"));
    await digitar($("[data-campo-colar]"), PLANILHA);
    await clicar($("[data-agrupar-colados]"));
    await escolherOpcao($("[data-tipo-padrao]"), "PRODUTO");
    await clicar($("[data-adicionar-colados]"));
    expect(titulos()).toEqual([]);
    const corpo = await salvar();
    expect(corpo.produtos.map((x: any) => x.descricao)).toEqual(["Tubo de cobre", "Capacitor 35uF"]);
    expect(Object.keys(corpo.produtos[0])).not.toContain("pavimento");
  });

  it("o preço travado da tabela do cliente vale sobre o da planilha", async () => {
    respostas["GET /api/clientes/c1/tabela-preco"] = { status: 200, corpo: { id: "t1", nome: "Rede", itens: { s1: { valorFinal: 400 } } } };
    await montar({}, montarPermissoes({ orcamentos: ["visualizar", "criar", "editar"] }));
    await colarNaBusca("Limpeza de split\t2\t450,00");
    expect(texto("[data-item-colado]")).toContain("preço da tabela do cliente");
    expect(texto("[data-total-colado]")).toBe("R$ 800,00");
  });

  it("a coluna trocada à mão refaz a leitura; sem descrição não adiciona", async () => {
    await montar();
    await colarNaBusca("Split\tCassete\t2\t100,00");
    await escolherOpcao($("[data-coluna-colada='0']"), "descricao");
    expect(texto("[data-item-colado]")).toContain("Split");
    await escolherOpcao($("[data-coluna-colada='0']"), "");
    expect($<HTMLButtonElement>("[data-adicionar-colados]")!.disabled).toBe(true);
    expect(document.body.textContent).toContain("Falta indicar a coluna da descrição.");
  });
});
