// @vitest-environment happy-dom
/**
 * O VENDEDOR NA RUA e os itens do orçamento (components/orcamento/itens-tabela):
 *  - o item que não está no cadastro entra com o texto já digitado na busca, e o foco vai ao preço (quem não cadastra
 *    itens só via "Nenhum item encontrado." e digitava tudo de novo na linha em branco);
 *  - "Linha em branco" leva o foco à descrição;
 *  - a linha com valor e sem descrição barra o salvar no campo: ela sumia sem aviso, com o valor;
 *  - o nome do item é um campo que quebra linha, sem aceitar outra linha de texto.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: () => {}, back: vi.fn() }),
  usePathname: () => "/orcamentos/novo", useSearchParams: () => new URLSearchParams(),
}));

const BASE = {
  mode: "novo", clienteIdInicial: "c1",
  clientes: [{ id: "c1", nome: "Jussara Lima", nomeFantasia: null }],
  catalogoServicos: [{ id: "s1", nome: "Limpeza de split", descricao: null, unidade: "UN", valorPadrao: 500 }],
  catalogoProdutos: [], tecnicos: [], termoTemplates: [],
};
let root: Root | null = null;
const posts: any[] = [];
beforeAll(async () => { await import("@/components/forms/orcamento-form"); }, 120_000);
beforeEach(() => {
  posts.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const post = init.method === "POST";
    if (post && url === "/api/orcamentos") posts.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify(url.includes("/tabela-preco") ? null : post ? { id: "o1" } : []), { status: post ? 201 : 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(async () => { await act(async () => { root?.unmount(); }); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { await new Promise((r) => setTimeout(r, 160)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = <T extends Element = HTMLElement>(sel: string) => [...document.querySelectorAll(sel)] as T[];
async function montar() {
  const [{ OrcamentoForm }, { PermissoesProvider }] = await Promise.all([import("@/components/forms/orcamento-form"), import("@/components/providers/permissoes-provider")]);
  root = createRoot(document.body.appendChild(document.createElement("div")));
  // O vendedor: cria orçamento, não cadastra serviço nem produto
  const permissoes = { orcamentos: permissoesTotais().orcamentos, clientes: permissoesTotais().clientes };
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoes as any, children: createElement(OrcamentoForm as any, BASE) })); });
  await esperar();
}
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null | undefined, v: string) {
  expect(el).toBeTruthy();
  await act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, v);
    el!.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await esperar();
}
const busca = () => $<HTMLInputElement>("input[placeholder^='Pesquisar serviço']");
const livre = () => $("[data-item-livre]");
const nomes = () => $$<HTMLTextAreaElement>("[aria-label='Descrição do item']");
const emBranco = () => clicar($$("button").find((b) => b.textContent?.includes("Linha em branco")));
const enviar = async () => { await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); }); await esperar(); };
const enter = async () => { await act(async () => { busca()!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })); }); await esperar(); };

describe("item que não está no cadastro", () => {
  it("quem não cadastra itens usa o que já digitou: a linha entra com o nome, o foco vai ao preço e o salvar leva", async () => {
    await montar();
    await digitar(busca(), "Suporte reforçado");
    expect($$("button").some((b) => b.textContent?.includes("Criar “"))).toBe(false);
    expect(livre()?.textContent).toBe("Usar “Suporte reforçado” sem cadastrar");
    await clicar(livre());
    expect(nomes().map((n) => n.value)).toEqual(["Suporte reforçado"]);
    expect(document.activeElement).toBe($("[data-campo='unitario']"));
    expect(busca()!.value).toBe("");
    await digitar($("[data-campo='unitario']"), "185,50");
    await enviar();
    expect(posts[0].servicos).toEqual([expect.objectContaining({ catalogoId: null, descricao: "Suporte reforçado", valorUnitario: 185.5 })]);
  });

  it("aparece também junto de itens parecidos, e some quando o nome é o do cadastro", async () => {
    await montar();
    await digitar(busca(), "Limpeza");
    expect($$("[data-opcao-catalogo]")).toHaveLength(1);
    expect(livre()).toBeTruthy();
    await digitar(busca(), "limpeza de split");
    expect(livre()).toBeNull();
  });

  it("Enter sem nenhum item achado não escolhe nada (varredura 16/12); com item achado, escolhe o item", async () => {
    await montar();
    await digitar(busca(), "Calço de borracha"); await enter();
    await digitar(busca(), "Limpe"); await enter();
    expect(nomes().map((n) => n.value)).toEqual(["Limpeza de split"]);
  });
});

describe("a linha em branco", () => {
  it("leva o foco à descrição", async () => {
    await montar();
    await emBranco();
    expect(document.activeElement).toBe(nomes()[0]);
  });

  it("com valor e sem descrição, o salvar para com o erro no campo; toda vazia, segue de fora", async () => {
    await montar();
    await digitar(busca(), "Limpe"); await clicar($("[data-opcao-catalogo]"));
    await emBranco();
    await digitar($$("[data-campo='unitario']")[1], "185,50");
    await enviar();
    expect(posts).toEqual([]);
    expect($('[data-campo-nome="servicos.1.descricao"] [aria-invalid="true"]')).toBe(nomes()[1]);
    expect($("[data-erros-linha]")?.textContent).toContain("Informe a descrição.");
    await digitar(nomes()[1], "Suporte\nreforçado");
    expect(nomes()[1].value).toBe("Suporte reforçado");
    await emBranco();
    await enviar();
    expect(posts[0].servicos.map((s: any) => s.descricao)).toEqual(["Limpeza de split", "Suporte reforçado"]);
  });
});
