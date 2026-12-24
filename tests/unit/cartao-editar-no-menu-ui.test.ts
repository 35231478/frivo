// @vitest-environment happy-dom
/**
 * Celular: no cartão de Produtos, Serviços e Tabelas de preço, o ⋮ é o único botão. O Editar fica dentro dele: em Tabelas o
 * toque no cartão abre a leitura, e a edição ficava a um passo escondido.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais, montarPermissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/configuracoes/tabelas-preco", useSearchParams: () => new URLSearchParams(""),
}));

let root: Root | null = null;
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });
const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 40)); });
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

async function menuDoCartao(role: string, permissoes: any) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const corpo = String(url).startsWith("/api/cadastros/tabelas-preco?")
      ? { itens: [{ id: "t1", nome: "Varejo", ativo: true, itens: [], _count: {} }], total: 1, pagina: 1, porPagina: 50, contagens: { todas: 1, ativas: 1 } } : [];
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { CadastroPadrao } = await import("@/components/cadastros/cadastro-padrao");
  const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role, permissoes, children: createElement(CadastroPadrao, { entidade: "tabelas-preco" } as any) })); });
  await esperar();
  const menus = [...document.querySelectorAll<HTMLElement>('[data-mais-acoes-registro="t1"]')];
  const noCartao = menus.find((m) => !m.closest("table"));
  if (!noCartao) return null;
  await act(async () => { noCartao.click(); }); await esperar();
  return [...document.querySelectorAll('[role="menuitem"]')].map(txt);
}

describe("cartão do celular: Editar no ⋮", () => {
  it("quem edita vê o Editar primeiro", async () => {
    expect((await menuDoCartao("ADMIN", permissoesTotais()))?.[0]).toBe("Editar");
  });
  it("quem só vê não ganha o Editar", async () => {
    expect((await menuDoCartao("OPERADOR", montarPermissoes({ configuracoes: ["visualizar"] }))) ?? []).not.toContain("Editar");
  });
});
