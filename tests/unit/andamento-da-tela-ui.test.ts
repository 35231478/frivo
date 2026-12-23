/**
 * @vitest-environment happy-dom
 *
 * Linha 120 das diferenças para o Field: ao escolher uma tela no menu, a anterior ficava parada, sem nenhum sinal de que
 * o clique valeu. O link do menu mostra uma linha fina no alto enquanto a tela não chega, e só se ela demorar.
 */
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let pending = false;
vi.mock("next/link", () => ({
  default: ({ children, prefetch: _p, ...r }: Record<string, unknown> & { children?: unknown }) => createElement("a", r, children as never),
  useLinkStatus: () => ({ pending }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ prefetch: () => {} }) }));

let root: Root; let caixa: HTMLDivElement;
const linha = () => document.querySelector("[data-andamento-tela]");
async function desenhar() {
  const { LinkMenu } = await import("@/components/layout/link-menu");
  await act(async () => { root.render(createElement(LinkMenu, { href: "/clientes" }, "Clientes")); });
}
beforeEach(() => { vi.useFakeTimers(); pending = false; caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa); });
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.useRealTimers(); });

describe("menu: a linha de andamento enquanto a tela não chega", () => {
  it("parado não mostra nada; a troca rápida não pisca; a demorada mostra e some quando a tela chega", async () => {
    await desenhar();
    expect(linha()).toBeNull();
    pending = true; await desenhar();
    await act(async () => { vi.advanceTimersByTime(100); });
    expect(linha()).toBeNull();
    await act(async () => { vi.advanceTimersByTime(100); });
    expect(linha()?.getAttribute("aria-label")).toBe("Carregando");
    pending = false; await desenhar();
    expect(linha()).toBeNull();
    expect(caixa.querySelector("a")!.textContent).toBe("Clientes");
  });
});
