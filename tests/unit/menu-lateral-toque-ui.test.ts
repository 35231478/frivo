// @vitest-environment happy-dom
/**
 * Tablet deitado (24/12): sem mouse, o menu recolhido não abre sozinho. A faixa é um botão só, que abre o menu com os nomes;
 * tocar fora ou escolher uma tela fecha. Trocar de módulo não fecha. Com mouse, nada muda (menu-lateral-recolher-ui).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { Sidebar } from "@/components/layout/sidebar";
import { permissoesTotais } from "@/lib/permissoes";
import { ESPERA_ABRIR_MENU, TELA_SEM_MOUSE } from "@/lib/layout/menu-lateral";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/dashboard", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/ui/avisos", () => ({ confirmar: async () => true, toast: () => {} }));

let caixa: HTMLDivElement, raiz: Root;
const sessao = { user: { id: "u1", name: "Gabi Souza", email: "g@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), perfilNome: "Administrador", empresaNome: "Clima Total" } } as any;
const casca = () => caixa.querySelector("[data-menu-lateral]") as HTMLElement;
const tocar = (e: Element) => act(() => { e.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); });
const abrir = () => caixa.querySelector("[data-abrir-menu-toque]");
const montar = (toque: boolean) => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: toque && q === TELA_SEM_MOUSE, addEventListener: () => {}, removeEventListener: () => {} }));
  act(() => { raiz.render(createElement(ModulosProvider as any, { desligados: [] }, createElement(Sidebar as any, { session: sessao, variant: "desktop", fixacaoInicial: "solto" }))); });
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
  localStorage.clear();
  caixa = document.createElement("div"); document.body.appendChild(caixa); raiz = createRoot(caixa);
});
afterEach(() => { act(() => raiz.unmount()); caixa.remove(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("menu lateral no toque", () => {
  it("o mouse imitado pelo toque não abre; o toque na faixa abre com os nomes", () => {
    montar(true);
    act(() => { casca().dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body })); vi.advanceTimersByTime(ESPERA_ABRIR_MENU + 50); });
    expect(casca().dataset.menuLateral).toBe("recolhido");
    expect(abrir()!.getAttribute("aria-label")).toBe("Abrir menu");
    tocar(abrir()!);
    expect(casca().dataset.menuLateral).toBe("hover");
    expect(abrir()).toBeNull();
  });
  it("tocar fora ou escolher uma tela fecha; trocar de módulo não", () => {
    montar(true);
    tocar(abrir()!); tocar(caixa.querySelector("[data-fundo-menu]")!);
    expect(casca().dataset.menuLateral).toBe("recolhido");
    tocar(abrir()!); tocar(caixa.querySelectorAll("[data-seletor-modulo]")[1]);
    expect(casca().dataset.menuLateral).toBe("hover");
    tocar(caixa.querySelector("nav a")!);
    expect(casca().dataset.menuLateral).toBe("recolhido");
  });
  it("com mouse, a faixa não tem o botão e o mouse abre", () => {
    montar(false);
    expect(abrir()).toBeNull();
    act(() => { casca().dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body })); vi.advanceTimersByTime(ESPERA_ABRIR_MENU + 50); });
    expect(casca().dataset.menuLateral).toBe("hover");
    expect(caixa.querySelector("[data-fundo-menu]")).toBeNull();
  });
});
