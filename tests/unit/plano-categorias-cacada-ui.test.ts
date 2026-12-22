// @vitest-environment happy-dom
/**
 * Categorias financeiras num DOM de verdade (API simulada) — caçada de configurações, 22/12:
 *  - C-4: Enter repetido no formulário de categoria manda UM cadastro (antes, um por Enter);
 *  - C-7: grupo só com categorias inativas não oferece "Excluir" na aba Ativas (o DELETE dava 409).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/financeiro/categorias", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/avisos", () => ({ toast: vi.fn(), confirmar: vi.fn(async () => true) }));

const ITENS = [
  { id: "g1", nome: "Receitas de serviços", tipo: "RECEITA", grupo: true, grupoId: null, codigo: "3.01", cor: null, ativo: true },
  { id: "c1", nome: "Locação antiga", tipo: "RECEITA", grupo: false, grupoId: "g1", codigo: null, cor: null, ativo: false },
  { id: "g2", nome: "Outras receitas", tipo: "RECEITA", grupo: true, grupoId: null, codigo: "3.02", cor: null, ativo: true },
];

let root: Root; let el: HTMLElement;
const posts: unknown[] = [];
const $ = (s: string) => el.querySelector(s) as HTMLElement | null;
const esperar = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

beforeEach(() => {
  posts.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      posts.push(JSON.parse(String(init.body)));
      await new Promise((r) => setTimeout(r, 50)); // a resposta demora: dá tempo de o Enter repetir
      return new Response(JSON.stringify({ id: "nova", nome: "Aluguel de andaime" }), { status: 201 });
    }
    if (String(url).startsWith("/api/categorias-financeiras/plano")) return new Response(JSON.stringify({ itens: ITENS, uso: {}, usadas: [] }));
    return new Response(JSON.stringify({}));
  }));
  el = document.createElement("div");
  document.body.appendChild(el);
});
afterEach(() => { act(() => root.unmount()); el.remove(); vi.unstubAllGlobals(); });

async function tela() {
  const { PlanoCategorias } = await import("@/components/financeiro/plano-categorias");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  root = createRoot(el);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "ADMIN", children: createElement(PlanoCategorias) })); });
  await esperar(10);
}

describe("Categorias — caçada de configurações (DOM)", () => {
  it("C-7: o grupo com uma categoria inativa não mostra Excluir na aba Ativas; o grupo vazio mostra", async () => {
    await tela();
    expect($('[data-editar="g1"]')).not.toBeNull();
    expect($('[data-excluir="g1"]')).toBeNull();
    expect($('[data-excluir="g2"]')).not.toBeNull();
  }, 60_000);

  it("C-4: Enter três vezes seguidas no formulário = um cadastro só", async () => {
    await tela();
    await act(async () => { $('[data-novo-no-grupo="g2"]')!.click(); });
    await esperar(10);
    const form = document.querySelector("[data-form-categoria]") as HTMLFormElement;
    const nome = form.querySelector("input") as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(nome, "Aluguel de andaime");
      nome.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      for (let i = 0; i < 3; i++) form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await esperar(120);
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ nome: "Aluguel de andaime", tipo: "RECEITA", grupoId: "g2" });
  }, 60_000);
});
