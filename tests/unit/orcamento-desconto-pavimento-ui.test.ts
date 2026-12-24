// @vitest-environment happy-dom
/**
 * Desconto do pavimento na tabela de itens, num DOM de verdade: em % ou R$, entra no total na hora e vai no que se
 * grava; o desconto da venda vale sobre o que sobra. Dados fictícios.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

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

async function montar(props: Record<string, unknown> = {}) {
  const [{ OrcamentoForm }, { PermissoesProvider }] = await Promise.all([import("@/components/forms/orcamento-form"), import("@/components/providers/permissoes-provider")]);
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(OrcamentoForm as any, { mode: "novo", ...BASE, ...props }) }));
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

describe("desconto do pavimento na tela", () => {
  it("desconto do pavimento: em % ou R$, acompanha o nome, entra no total e no que se grava; remover tira", async () => {
    const texto = (sel: string) => $(sel)?.textContent?.replace(/\s+/g, " ").trim();
    await montar();
    await adicionar(BUSCA, "Limpeza de split");
    expect($("[data-dar-desconto]")).toBeNull();
    await clicar($("[data-adicionar-pavimento]"));
    await adicionar(BUSCA, "Capacitor 35uF");
    await clicar($("[data-dar-desconto]"));
    await clicar($("[data-desconto-do-pavimento] [data-desconto-tipo='PERCENTUAL']"));
    await digitar($("[data-desconto-do-pavimento] [data-desconto-valor]"), "10");
    expect([texto("[data-valor-do-desconto]"), texto("[data-total-do-pavimento]")]).toEqual(["− R$ 55,00", "R$ 495,00"]);
    expect(valor("total-geral")).toBe("R$ 495,00");
    // O da venda vale sobre o que sobra: 10% de 495
    await clicar($("[data-desconto-venda] [data-desconto-tipo='PERCENTUAL']"));
    await digitar($("[data-desconto-venda] [data-desconto-valor]"), "10");
    expect(valor("total-geral")).toBe("R$ 445,50");
    expect(texto("[data-desconto-dos-pavimentos]")).toContain("R$ 55,00");
    await renomear("Térreo", "Subsolo");
    expect(texto("[data-valor-do-desconto]")).toBe("− R$ 55,00");
    const corpo = await salvar();
    expect(corpo.descontosPavimento).toEqual({ pavimentos: [{ pavimento: "Subsolo", valor: 10, tipo: "PERCENTUAL" }], geral: { valor: 10, tipo: "PERCENTUAL" } });
    expect(corpo.descontoServicos + corpo.descontoProdutos).toBeCloseTo(104.5, 2);
    await clicar($("[data-remover-grupo]"));
    expect(valor("total-geral")).toBe("R$ 495,00");
  });
});
