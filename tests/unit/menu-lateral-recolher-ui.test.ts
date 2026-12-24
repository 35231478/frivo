// @vitest-environment happy-dom
/**
 * Anotação do Edione (16/12): "o ícone de recolher está amador; a lateral abre e fecha sozinha ao passar o mouse e
 * fica fixa aberta quando clica no ícone (como Conta Azul/Field)". O menu de verdade num DOM:
 *  - fixo: ícone discreto "Recolher menu" ao lado do perfil; o clique recolhe na hora e guarda a escolha;
 *  - recolhido: sem ícone (só os ícones do menu); passar o mouse abre por cima da página e mostra "Manter menu aberto";
 *  - o clique nele fixa aberto e guarda; sair com o mouse não fecha mais;
 *  - os itens e a ordem do menu não mudam com o estado.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { Sidebar } from "@/components/layout/sidebar";
import { permissoesTotais } from "@/lib/permissoes";
import { chaveMenuLateral, ESPERA_ABRIR_MENU, ESPERA_FECHAR_MENU } from "@/lib/layout/menu-lateral";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/dashboard",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", () => ({ confirmar: async () => true, toast: () => {} }));

let caixa: HTMLDivElement;
let raiz: Root;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } })));
  localStorage.clear();
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
});
afterEach(() => {
  act(() => raiz.unmount());
  caixa.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const sessao = { user: { id: "u1", name: "Gabi Souza", email: "g@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), perfilNome: "Administrador", empresaNome: "Clima Total" } } as any;
const casca = () => caixa.querySelector("[data-menu-lateral]") as HTMLElement;
const icone = () => caixa.querySelector("[data-alternar-menu]") as HTMLButtonElement | null;
const itens = () => [...caixa.querySelectorAll("nav a, nav button[aria-expanded]")].map((e) => e.textContent!.trim()).filter(Boolean);
const montar = (fixacaoInicial: "fixo" | "solto") =>
  act(() => { raiz.render(createElement(ModulosProvider as any, { desligados: [] }, createElement(Sidebar as any, { session: sessao, variant: "desktop", fixacaoInicial }))); });
const mouse = (tipo: "mouseover" | "mouseout") => act(() => {
  casca().dispatchEvent(new MouseEvent(tipo, { bubbles: true, relatedTarget: document.body }));
});
const esperar = (ms: number) => act(() => { vi.advanceTimersByTime(ms + 10); });

describe("menu lateral: recolher e fixar pelo ícone ao lado do perfil (16/12)", () => {
  it("fixo: mostra 'Recolher menu'; o clique recolhe na hora, guarda e some o ícone", () => {
    montar("fixo");
    expect(casca().dataset.menuLateral).toBe("aberto");
    expect(icone()!.getAttribute("aria-label")).toBe("Recolher menu");
    expect(icone()!.className).not.toContain("absolute");
    act(() => { icone()!.click(); });
    expect(casca().dataset.menuLateral).toBe("recolhido");
    expect(casca().dataset.menuPreferencia).toBe("solto");
    expect(icone()).toBeNull();
    expect(localStorage.getItem(chaveMenuLateral("u1"))).toBe("solto");
    expect(caixa.querySelectorAll("nav a").length).toBeGreaterThan(0);
  });

  it("fixo, com um grupo aberto: não segura o Esc nem o Ctrl+Enter da tela cheia e do formulário", async () => {
    const { escFechaTelaCheia } = await import("@/components/ui/tela-cheia");
    const { escPodeSair } = await import("@/lib/ui/sair-sem-salvar");
    montar("fixo");
    const grupo = caixa.querySelector<HTMLElement>("nav button[aria-expanded]")!;
    if (grupo.getAttribute("aria-expanded") !== "true") act(() => { grupo.click(); });
    expect(grupo.getAttribute("aria-expanded")).toBe("true");
    for (const el of caixa.querySelectorAll("*")) (el as any).getClientRects = () => [1]; // visível
    expect([escFechaTelaCheia(null, caixa), escPodeSair(caixa)]).toEqual([true, true]);
    // O menu da conta, aberto, continua segurando: o Esc é dele
    act(() => { caixa.querySelector<HTMLElement>("aside button[aria-haspopup=menu]")!.click(); });
    for (const el of caixa.querySelectorAll("*")) (el as any).getClientRects = () => [1];
    expect([escFechaTelaCheia(null, caixa), escPodeSair(caixa)]).toEqual([false, false]);
  });

  it("recolhido: o mouse abre por cima, o ícone vira 'Manter menu aberto', e o clique fixa", () => {
    montar("solto");
    expect(casca().dataset.menuLateral).toBe("recolhido");
    expect(icone()).toBeNull();
    mouse("mouseover");
    esperar(ESPERA_ABRIR_MENU);
    expect(casca().dataset.menuLateral).toBe("hover");
    expect(icone()!.getAttribute("aria-label")).toBe("Manter menu aberto");
    act(() => { icone()!.click(); });
    expect(casca().dataset.menuLateral).toBe("aberto");
    expect(localStorage.getItem(chaveMenuLateral("u1"))).toBe("fixo");
    mouse("mouseout");
    esperar(ESPERA_FECHAR_MENU);
    expect(casca().dataset.menuLateral).toBe("aberto");
  });

  it("solto: tirar o mouse fecha de novo; os itens e a ordem são os mesmos aberto pelo mouse e fixo", () => {
    montar("solto");
    mouse("mouseover");
    esperar(ESPERA_ABRIR_MENU);
    const peloMouse = itens();
    mouse("mouseout");
    esperar(ESPERA_FECHAR_MENU);
    expect(casca().dataset.menuLateral).toBe("recolhido");
    act(() => raiz.unmount());
    raiz = createRoot(caixa);
    localStorage.clear();
    montar("fixo");
    expect(itens()).toEqual(peloMouse);
  });
});
