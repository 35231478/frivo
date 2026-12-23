// @vitest-environment happy-dom
/**
 * Frente F (item 6): a seção Variações do formulário do produto num DOM de verdade. Dados fictícios.
 *  - produto novo: monta antes de salvar e guarda no formulário (`variacoes`); variação: aponta o principal e não carrega nada;
 *  - atributo com valores (Enter ou Adicionar) mostra as combinações com o nome e o preço do principal de dica;
 *  - Salvar variações manda atributos e, por combinação, preço e código de barras; o preço salvo volta em reais;
 *  - tirar um valor avisa quais variações ficam inativas; atributo repetido bloqueia o salvar;
 *  - sem permissão de editar: tudo somente leitura e sem botão.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { VariacoesDoProdutoSecao } from "@/components/produtos/variacoes-produto";
import { FormatoDoProduto } from "@/components/produtos/formato-produto";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const avisos = vi.hoisted(() => ({ toasts: [] as string[] }));
vi.mock("@/components/ui/avisos", () => ({ toast: (m: string) => avisos.toasts.push(m), confirmar: vi.fn(async () => true) }));

let root: Root | null = null; let caixa: HTMLDivElement;
let pedidos: { url: string; metodo: string; corpo?: any }[];

const BASE = { produto: { id: "p1", codigo: 10, nome: "Ar split", valorPadrao: 2890, ativo: true }, principal: null };
const SALVO = {
  ...BASE, criadas: 2, atualizadas: 0, inativadas: 0,
  atributos: [{ nome: "Capacidade", valores: ["9.000", "12.000"] }],
  variacoes: [
    { id: "v1", codigo: 11, nome: "Ar split · 9.000", valores: { Capacidade: "9.000" }, chave: "capacidade=9.000", valorPadrao: 2890, gtin: null, saldo: 0, ativo: true },
    { id: "v2", codigo: 12, nome: "Ar split · 12.000", valores: { Capacidade: "12.000" }, chave: "capacidade=12.000", valorPadrao: 3290.5, gtin: "7891234567895", saldo: 3, ativo: true },
  ],
};
let inicial: any;

beforeEach(() => {
  avisos.toasts = []; pedidos = []; inicial = { ...BASE, atributos: [], variacoes: [] };
  vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada); const metodo = init?.method ?? "GET";
    pedidos.push({ url, metodo, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    const r = metodo === "PUT" ? SALVO : inicial;
    return new Response(JSON.stringify(r), { status: 200, headers: { "content-type": "application/json" } });
  }));
  caixa = document.createElement("div"); document.body.appendChild(caixa);
});
afterEach(() => { act(() => root?.unmount()); root = null; caixa.remove(); vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(item: any, bloqueado = false) {
  root = createRoot(caixa);
  const campos = [{ key: "variacaoAtributos", label: "Variações", tipo: "estruturado", grupo: "Variações" }] as any;
  await act(async () => { root!.render(createElement(VariacoesDoProdutoSecao, { item, campos, valores: {}, mudar: () => {}, bloqueado: () => bloqueado })); });
  await esperar();
}
const q = <T extends Element = HTMLElement>(s: string) => caixa.querySelector(s) as unknown as T;
const digitar = (el: HTMLInputElement, v: string) => act(() => {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true }));
});
const clicar = async (el: Element) => { await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const enter = (el: HTMLInputElement) => act(() => { el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });

describe("Variações do produto (tela)", () => {
  it("produto novo: as combinações ficam no formulário, com SKU, EAN e valor, sem gravar nada", async () => {
    let form: Record<string, string> = {};
    const Novo = () => {
      const [valores, setValores] = useState<Record<string, string>>({ nome: "Suporte", valorPadrao: "50,00", controlaEstoque: "true" });
      form = valores;
      const campos = [{ key: "variacaoAtributos", label: "Variações", tipo: "estruturado", grupo: "Variações" }] as any;
      return createElement(VariacoesDoProdutoSecao, { item: null, campos, valores, mudar: (k: string, v: string) => setValores((f) => ({ ...f, [k]: v })), bloqueado: () => false });
    };
    root = createRoot(caixa);
    await act(async () => { root!.render(createElement(Novo)); });
    await clicar(q("[data-adicionar-atributo]"));
    digitar(q('[data-nome-atributo="0"]'), "Cor");
    digitar(q('[data-novo-valor="0"]'), "Branco"); enter(q('[data-novo-valor="0"]'));
    digitar(q('[data-sku-variacao="cor=branco"]'), "SUP-B");
    digitar(q('[data-preco-variacao="cor=branco"]'), "45,00");
    await esperar();
    expect(q("[data-combinacao] p").textContent).toBe("Suporte · Branco");
    expect(JSON.parse(form.variacoes)).toEqual({ atributos: [{ nome: "Cor", valores: ["Branco"] }], variacoes: [{ chave: "cor=branco", valorPadrao: "45,00", gtin: null, sku: "SUP-B" }] });
    expect(q("[data-salvar-variacoes]")).toBeNull();
    await clicar(q('[data-remover-atributo="0"]'));
    expect(form.variacoes).toBe("");
    expect(pedidos).toHaveLength(0);
  });

  it("variação não carrega nada", async () => {
    await montar({ id: "v1", nome: "Ar split · 9.000", ativo: true, produtoPaiId: "p1", produtoPai: { id: "p1", nome: "Ar split" } });
    expect(caixa.textContent).toMatch(/é uma variação de Ar split/);
    expect(pedidos).toHaveLength(0);
  });

  it("monta as combinações, salva e mostra o preço em reais", async () => {
    await montar({ id: "p1", nome: "Ar split", ativo: true });
    expect(pedidos[0]).toMatchObject({ url: "/api/produtos/p1/variacoes", metodo: "GET" });
    await clicar(q("[data-adicionar-atributo]"));
    digitar(q('[data-nome-atributo="0"]'), "Capacidade");
    digitar(q('[data-novo-valor="0"]'), "9.000"); enter(q('[data-novo-valor="0"]'));
    digitar(q('[data-novo-valor="0"]'), "12.000"); await clicar(q('[data-adicionar-valor="0"]'));
    const linhas = caixa.querySelectorAll("[data-combinacao]");
    expect([...linhas].map((l) => l.querySelector("p")!.textContent)).toEqual(["Ar split · 9.000", "Ar split · 12.000"]);
    expect(caixa.textContent).toMatch(/2 variações/);
    expect(q<HTMLInputElement>('[data-preco-variacao="capacidade=9.000"]').placeholder).toMatch(/2\.890,00/);
    digitar(q('[data-preco-variacao="capacidade=12.000"]'), "3.290,50");
    digitar(q('[data-gtin-variacao="capacidade=12.000"]'), "7891234567895");
    await clicar(q("[data-salvar-variacoes]"));
    const put = pedidos.find((p) => p.metodo === "PUT")!;
    expect(put.corpo).toEqual({
      atributos: [{ nome: "Capacidade", valores: ["9.000", "12.000"] }],
      variacoes: [{ chave: "capacidade=9.000", valorPadrao: null, gtin: null, sku: null }, { chave: "capacidade=12.000", valorPadrao: "3.290,50", gtin: "7891234567895", sku: null }],
    });
    expect(avisos.toasts).toEqual(["Variações salvas: 2 criadas."]);
    expect(q<HTMLInputElement>('[data-preco-variacao="capacidade=12.000"]').value).toBe("3.290,50");
    expect(caixa.textContent).toMatch(/Cód\. 12 · saldo 3/);
  });

  it("tirar um valor avisa o que fica inativo; atributo repetido bloqueia", async () => {
    inicial = SALVO;
    await montar({ id: "p1", nome: "Ar split", ativo: true });
    await clicar(q('[data-valor-atributo="12.000"] button'));
    expect(q("[data-variacoes-saem]").textContent).toMatch(/fica inativa ao salvar.*Ar split · 12\.000/);
    await clicar(q("[data-adicionar-atributo]"));
    digitar(q('[data-nome-atributo="1"]'), "capacidade");
    expect(q("[data-erro-atributos]").textContent).toMatch(/"capacidade" está repetido/);
    expect(q<HTMLButtonElement>("[data-salvar-variacoes]").disabled).toBe(true);
  });

  it("sem permissão: somente leitura", async () => {
    inicial = SALVO;
    await montar({ id: "p1", nome: "Ar split", ativo: true }, true);
    expect(q("[data-salvar-variacoes]")).toBeNull();
    expect(q("[data-adicionar-atributo]")).toBeNull();
    expect(q<HTMLInputElement>('[data-preco-variacao="capacidade=9.000"]').disabled).toBe(true);
  });

  it("coluna Formato", async () => {
    root = createRoot(caixa);
    await act(async () => {
      root!.render(createElement("div", null,
        createElement(FormatoDoProduto, { produto: {} }),
        createElement(FormatoDoProduto, { produto: { _count: { variacoes: 4 } } }),
        createElement(FormatoDoProduto, { produto: { kit: { id: "k1" } } }),
        createElement(FormatoDoProduto, { produto: { produtoPaiId: "p1", produtoPai: { nome: "Ar split" } } })));
    });
    expect([...caixa.querySelectorAll("[data-formato]")].map((e) => e.textContent)).toEqual(["Simples", "Com variação (4)", "Kit de produtos", "Variação"]);
  });
});
