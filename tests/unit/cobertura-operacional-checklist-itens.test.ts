// @vitest-environment happy-dom
/**
 * Cobertura do operacional, VO-24 (Configurações › Checklists de veículo): ao salvar um modelo com um item a mais (ou a
 * menos), a coluna Itens continuava com o número de antes; só acertava ao recarregar a página. A API devolve o modelo
 * com os itens ativos e sem o `_count` da lista, e a linha nova guardava o `_count.itens` da antiga. Dados fictícios.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = { push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/configuracoes/checklists-veiculo", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: ({ href, children, ...resto }: any) => React.createElement("a", { href, ...resto }, children) };
});
vi.mock("@/components/ui/avisos", async (o) => ({ ...(await o<object>()), toast: vi.fn(), confirmar: vi.fn(async () => true) }));

const item = (id: string, descricao: string) => ({ id, categoria: "Motor", descricao, tipo: "OK_NOK", opcoes: ["OK", "NOK"], obrigatorio: true, ordem: 0 });
const MODELO = { id: "m1", nome: "Checklist diário do carro", frequencia: "DIARIO", ativo: true, itens: [item("i1", "Nível do óleo")], _count: { itens: 1, preenchidos: 4 } };

let raiz: Root | null = null;
let caixa: HTMLDivElement;
let salvo: unknown;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    const metodo = String(init.method ?? "GET");
    const corpo = metodo === "PUT" && String(url) === "/api/checklist-templates/m1" ? salvo : String(url) === "/api/checklist-templates" ? [MODELO] : {};
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  caixa = document.createElement("div"); document.body.appendChild(caixa);
});
afterEach(() => { act(() => raiz?.unmount()); raiz = null; caixa.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (s: string) => document.querySelector(s) as HTMLElement | null;
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null) => { expect(el, "elemento").toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
async function digitar(el: Element | null, v: string) {
  expect(el, "campo").toBeTruthy();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v); el!.dispatchEvent(new Event("input", { bubbles: true })); });
  await esperar();
}
async function abrir() {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { ChecklistTemplatesClient } = await import("@/components/config/checklist-templates-client");
  raiz = createRoot(caixa);
  await act(async () => { raiz!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(ChecklistTemplatesClient) })); });
  await esperar();
}
// A linha do modelo na tabela: Nome, Frequência, Itens, Preenchimentos
const celulas = () => [...document.querySelectorAll("tbody tr:first-child td")].map(texto);

describe("VO-24: a coluna Itens depois de salvar o modelo", () => {
  it("um item a mais: a coluna passa de 1 para 2 sem recarregar, e os preenchimentos ficam", async () => {
    salvo = { ...MODELO, _count: undefined, itens: [item("i1", "Nível do óleo"), item("i2", "Pneus calibrados")] };
    await abrir();
    expect(celulas()).toEqual(expect.arrayContaining(["Checklist diário do carro", "1", "4"]));
    await clicar($('[aria-label="Editar Checklist diário do carro"]'));
    await clicar($("[data-adicionar-item]"));
    await digitar($("[aria-label='Categoria do item 2']"), "Pneus");
    await digitar($("[aria-label='Descrição do item 2']"), "Pneus calibrados");
    await clicar($("[data-salvar-modelo]"));
    expect(celulas()).toEqual(expect.arrayContaining(["Checklist diário do carro", "2", "4"]));
    expect(celulas()).not.toContain("1");
  });

  it("um item a menos: a coluna passa de 2 para 1", async () => {
    const { mesclarModeloSalvo } = await import("@/components/config/checklist-templates-client");
    const lista = [{ ...MODELO, _count: { itens: 2, preenchidos: 4 } }];
    expect(mesclarModeloSalvo(lista as any[], { ...MODELO, _count: undefined } as any, false)[0]._count).toEqual({ itens: 1, preenchidos: 4 });
  });

  it("modelo novo entra no fim da lista", async () => {
    const { mesclarModeloSalvo } = await import("@/components/config/checklist-templates-client");
    const r = mesclarModeloSalvo([MODELO] as any[], { id: "m3", nome: "Checklist da moto", frequencia: "DIARIO", itens: [item("i9", "Corrente")] } as any, true);
    expect(r.map((m) => m.id)).toEqual(["m1", "m3"]);
  });
});
