// @vitest-environment happy-dom
/** Atualizar preço de venda no celular: cada produto vira um cartão com o nome de cada valor, sem rolar para o lado. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {} }), usePathname: () => "/x", useSearchParams: () => new URLSearchParams() }));

let root: Root; let caixa: HTMLDivElement;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ mudam: [], ficam: [{ produtoId: "p1", nome: "Filtro G4 fictício", codigo: "FIL01", antes: 100, depois: null, custo: 60 }] }), { status: 200, headers: { "Content-Type": "application/json" } })));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

it("o cartão traz os nomes no lugar do cabeçalho e os campos na largura dele", async () => {
  const { ReajustePrecoDoLote } = await import("@/components/produtos/acoes-produtos");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const nada = () => {};
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(ReajustePrecoDoLote, { ids: ["p1"], onFechar: nada, limpar: nada, recarregar: nada }) })); });
  await act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 60)); });
  const linha = document.querySelector<HTMLElement>("[data-previa-linha=p1]")!;
  expect([...linha.querySelectorAll("[data-nome-no-cartao]")].map((e) => e.textContent)).toEqual(["Custo médio", "Margem atual", "Preço atual", "Nova margem (%)", "Novo preço (R$)"]);
  expect(linha.className).toContain("max-sm:grid");
  expect(document.querySelector("[data-previa-reajuste] thead")!.className).toContain("max-sm:hidden");
  for (const campo of ["[data-nova-margem]", "[data-novo-preco]"]) expect(linha.querySelector(campo)!.className).toContain("max-sm:w-full");
});
