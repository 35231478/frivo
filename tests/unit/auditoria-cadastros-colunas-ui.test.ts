// @vitest-environment happy-dom
/** As colunas dos cadastros com os títulos do Conta Azul (auditoria: linhas 546 e 572), num DOM de verdade. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/x", useSearchParams: () => new URLSearchParams(),
}));

const ITENS = [{ id: "a", codigo: "MANU01", nome: "Primeiro", descricao: "Filial", tipo: "PRESTADO", valorPadrao: 100, valorCusto: 40, padrao: true, ativo: true }];
let root: Root;
let caixa: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const u = new URL(url, "http://localhost");
    const corpo = u.searchParams.get("sugestoes") === "1" ? { sugestoes: [] }
      : u.pathname.startsWith("/api/cadastros/") ? { itens: ITENS, total: 1, pagina: 1, porPagina: 50, contagens: { ativos: 1, inativos: 0, todos: 1 } } : {};
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });

async function titulos(entidade: "servicos" | "categorias-produto" | "marcas" | "unidades-medida" | "locais-estoque") {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { CadastroPadrao } = await import("@/components/cadastros/cadastro-padrao");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(CadastroPadrao, { entidade }) }));
  });
  await esperar();
  return [...caixa.querySelectorAll("thead th")].map((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim());
}

describe("colunas dos cadastros", () => {
  it("Serviços: Nome do serviço, Código, Tipo, Valor de custo, Valor de venda e Status", async () => {
    const t = await titulos("servicos");
    for (const c of ["Nome do serviço", "Código", "Tipo", "Valor de custo (R$)", "Valor de venda (R$)", "Status"]) expect(t, c).toContain(c);
    expect(t).not.toContain("Situação");
  });

  it("Locais de estoque: a Situação aparece já na aba que abre", async () => {
    const t = await titulos("locais-estoque");
    // Como no Conta Azul, a Descrição é coluna: não vai embaixo do nome
    for (const c of ["Nome do local", "Descrição", "Situação"]) expect(t, c).toContain(c);
  });

  it.each(["categorias-produto", "marcas", "unidades-medida", "locais-estoque"] as const)("%s: Editar e Excluir com o nome à vista em cada linha", async (entidade) => {
    await titulos(entidade);
    const linha = caixa.querySelector("tbody tr[data-linha]")!;
    expect([...linha.querySelectorAll("button")].map((b) => b.textContent?.trim()).filter(Boolean)).toEqual(["Editar", "Excluir"]);
  });

  it("Locais de estoque no celular: o cartão também traz a Situação", async () => {
    await titulos("locais-estoque");
    expect(caixa.querySelector("[data-cartao] [data-cartao-valor=situacao]")?.parentElement?.textContent).toBe("SituaçãoAtivo");
  });
});
