// @vitest-environment happy-dom
/**
 * O equipamento na linha do orçamento, num DOM de verdade: sem equipamento no cliente nada aparece; a escolha mostra os
 * nomes na linha e vai no salvar; o preço e a quantidade não mudam. Dados fictícios.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/orcamentos/novo", useSearchParams: () => new URLSearchParams(),
}));

let root: Root, caixa: HTMLDivElement, respostas: Record<string, unknown>;
const chamadas: { url: string; metodo: string; corpo: any }[] = [];
const equip = (n: number, unidadeId = "u1") => ({ id: `e${n}`, nome: `Consultório ${n}`, tipo: "AR_CONDICIONADO_SPLIT", marca: "Gélida", modelo: "G1", ativo: true, unidadeId, unidade: { id: unidadeId, nome: unidadeId === "u1" ? "Matriz" : "Filial" } });
const DO_CLIENTE = "GET /api/equipamentos?resumo=1&clienteId=c1";
const BASE = {
  clientes: [{ id: "c1", nome: "Clínica Fictícia" }, { id: "c2", nome: "Padaria Fictícia" }],
  catalogoServicos: [{ id: "s1", nome: "Limpeza de split", descricao: null, unidade: "UN", valorPadrao: 500 }],
  catalogoProdutos: [], tecnicos: [], termoTemplates: [], clienteIdInicial: "c1",
};

beforeAll(async () => {
  await Promise.all([import("@/components/forms/orcamento-form"), import("@/components/providers/permissoes-provider")]);
}, 120_000);
beforeEach(() => {
  chamadas.length = 0;
  respostas = { "GET /api/clientes/c1/tabela-preco": null, [DO_CLIENTE]: [equip(3), equip(1), equip(2), equip(9, "u2")], "POST /api/orcamentos": { id: "o1" } };
  vi.stubGlobal("confirm", vi.fn(() => true));
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    chamadas.push({ url, metodo, corpo: init.body ? JSON.parse(String(init.body)) : null });
    const chave = Object.keys(respostas).filter((k) => `${metodo} ${url}`.startsWith(k)).sort((a, b) => b.length - a.length)[0];
    return new Response(JSON.stringify(chave ? respostas[chave] : metodo === "GET" ? [] : {}), { status: metodo === "POST" ? 201 : 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0)); });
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
async function adicionar() {
  await digitar($("input[placeholder='Pesquisar serviço ou produto por nome ou código...']"), "Limpe");
  await clicar($$("button").find((b) => b.textContent?.includes("Limpeza de split")));
}
async function salvar() {
  await digitar($("input[data-nome-orcamento]"), "Manutenção");
  await act(async () => { $("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  await esperar();
  return chamadas.find((c) => c.metodo === "POST" && c.url === "/api/orcamentos")?.corpo;
}
const naLinha = () => $("[data-equipamentos-da-linha]");
const daJanela = () => $$<HTMLLabelElement>("[data-escolher-equipamentos] label").filter((l) => l.textContent?.includes("Consultório"));

describe("equipamento na linha do orçamento", () => {
  it("cliente sem equipamento: a linha não oferece, e salva como sempre", async () => {
    respostas[DO_CLIENTE] = [];
    await montar();
    await adicionar();
    expect($$("[data-item-linha]")).toHaveLength(1);
    expect(naLinha()).toBeNull();
    expect((await salvar()).servicos[0]).toMatchObject({ descricao: "Limpeza de split", valorTotal: 500, equipamentoIds: [] });
  });

  it("marcar: os nomes aparecem juntos na linha, vão no salvar, e o valor é o mesmo", async () => {
    await montar();
    await adicionar();
    expect(naLinha()!.textContent).toBe("Equipamento");
    await clicar(naLinha());
    expect(daJanela()).toHaveLength(4);
    for (const n of ["Consultório 1", "Consultório 2", "Consultório 3"]) await clicar(daJanela().find((l) => l.textContent!.startsWith(n))!.querySelector("input"));
    await clicar($("[data-salvar-equipamentos]"));
    expect(naLinha()!.textContent).toBe("Consultório 1 a 3");
    const s = (await salvar()).servicos[0];
    expect([...s.equipamentoIds].sort()).toEqual(["e1", "e2", "e3"]);
    expect(s).toMatchObject({ quantidade: 1, valorUnitario: 500, valorTotal: 500 });
  });

  it("cancelar a janela não muda a linha", async () => {
    await montar();
    await adicionar();
    await clicar(naLinha());
    await clicar(daJanela()[0].querySelector("input"));
    await clicar($$("button").find((b) => b.textContent === "Cancelar" && b.closest("[role='dialog']")));
    expect(naLinha()!.textContent).toBe("Equipamento");
  });

  it("o item sugerido pela OS já nasce com o equipamento", async () => {
    await montar({ osOrigem: { id: "os1", numero: "OS-1" }, itensDaOs: [{ tipo: "SERVICO", catalogoId: "s1", nome: "Limpeza de split", quantidade: 1, valorUnitario: 500, motivo: "Pedido do técnico", equipamentoIds: ["e9"] }] });
    expect(naLinha()!.textContent).toBe("Consultório 9");
    expect((await salvar()).servicos[0].equipamentoIds).toEqual(["e9"]);
  });
});
