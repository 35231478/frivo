// @vitest-environment happy-dom
/** Ficha do cliente (24/12): o "Novo ▾" abre com todos os itens, cada um com o ícone. Item sem ícone derrubava a ficha. */
import { afterEach, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { itensDoNovo } from "@/lib/clientes/cabecalho";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, back() {}, refresh() {} }), usePathname: () => "/clientes/c1", useSearchParams: () => new URLSearchParams() }));
let root: Root | null = null;
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; });

it("abre com a reclamação e os outros itens", async () => {
  const itens = itensDoNovo("c1", true, () => true, true);
  const { CabecalhoCliente } = await import("@/components/clientes/cabecalho-cliente");
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => { root!.render(createElement(CabecalhoCliente, { titulo: "Clínica Vitta", voltarHref: "/clientes", voltarRotulo: "Voltar para a lista", sinais: [], itensNovo: itens } as any)); });
  await act(async () => { (document.querySelector("[data-menu-novo]") as HTMLElement).click(); });
  const abertos = [...document.querySelectorAll("[role=menuitem]")];
  expect(abertos.map((i) => i.textContent)).toEqual(itens.map((i) => i.rotulo));
  expect(abertos.every((i) => i.querySelector("svg"))).toBe(true);
});
