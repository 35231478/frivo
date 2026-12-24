// @vitest-environment happy-dom
/**
 * Junção de 16/12: Despesas de campo vira aba de Contas a pagar. A despesa aprovada já vira conta a pagar, mas a fila de
 * aprovação e o reembolso só existem em Despesas de campo: por isso aba (as duas rotas continuam), não filtro.
 *  - a barra de abas (AbasDaTela): duas abas, a da rota com aria-current; com uma aba só, não aparece;
 *  - o menu: um item só, "Contas a pagar", que acende nas duas rotas (/financeiro/despesas-campo não é prefixo dele);
 *  - as abas de cada página seguem a regra de entrada das duas (Financeiro › Visualizar).
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { Sidebar } from "@/components/layout/sidebar";
import { AbasDaTela } from "@/components/layout/abas-da-tela";
import { abasContasPagar } from "@/lib/financeiro/abas-contas-pagar";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
const nav = vi.hoisted(() => ({ pathname: "/financeiro/contas-pagar" }));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", () => ({ confirmar: async () => true, toast: () => {} }));

let caixa: HTMLDivElement;
let raiz: Root;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } })));
  localStorage.clear();
  nav.pathname = "/financeiro/contas-pagar";
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
});
afterEach(() => {
  act(() => raiz.unmount());
  caixa.remove();
  vi.unstubAllGlobals();
});

const ABAS = [
  { href: "/financeiro/contas-pagar", label: "Contas a pagar" },
  { href: "/financeiro/despesas-campo", label: "Despesas de campo" },
];

describe("AbasDaTela", () => {
  it("duas abas: a da rota atual com aria-current", () => {
    nav.pathname = "/financeiro/despesas-campo";
    act(() => { raiz.render(createElement(AbasDaTela, { abas: ABAS })); });
    const links = [...caixa.querySelectorAll("[data-abas-da-tela] a")];
    expect(links.map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("aria-current")])).toEqual([
      ["Contas a pagar", "/financeiro/contas-pagar", null],
      ["Despesas de campo", "/financeiro/despesas-campo", "page"],
    ]);
  });

  it("com uma aba só, a barra não aparece", () => {
    act(() => { raiz.render(createElement(AbasDaTela, { abas: ABAS.slice(0, 1) })); });
    expect(caixa.querySelector("[data-abas-da-tela]")).toBeNull();
  });
});

const sessao = (permissoes: Permissoes, role = "OPERADOR") =>
  ({ user: { id: "u1", name: "Gabi", email: "g@x.com", empresaId: "e1", role, permissoes, perfilNome: "Gestor", empresaNome: "Clima Total" } }) as any;
const menu = () => caixa.querySelector("nav")!;
const linkDoMenu = (rotulo: string) => [...menu().querySelectorAll("a")].find((a) => a.textContent?.trim() === rotulo);

function montarMenu(permissoes: Permissoes, role?: string) {
  act(() => { raiz.render(createElement(ModulosProvider as any, { desligados: [] }, createElement(Sidebar as any, { session: sessao(permissoes, role), variant: "desktop" }))); });
}

describe("Menu: Despesas de campo como aba de Contas a pagar", () => {
  it("um item só, Contas a pagar, abrindo a lista de contas", () => {
    montarMenu(permissoesTotais(), "ADMIN");
    expect(linkDoMenu("Despesas de campo")).toBeUndefined();
    expect([...menu().querySelectorAll("a")].filter((a) => a.getAttribute("href") === "/financeiro/despesas-campo")).toHaveLength(0);
    expect(linkDoMenu("Contas a pagar")?.getAttribute("href")).toBe("/financeiro/contas-pagar");
  });

  it("o item acende nas duas rotas (e nas de dentro), e só ele", () => {
    for (const rota of ["/financeiro/contas-pagar", "/financeiro/contas-pagar/nova", "/financeiro/despesas-campo"]) {
      nav.pathname = rota;
      montarMenu(permissoesTotais(), "ADMIN");
      const ativos = [...menu().querySelectorAll('a[aria-current="page"]')].map((a) => a.textContent?.trim());
      expect(ativos, rota).toEqual(["Contas a pagar"]);
    }
  });

  it("quem entra no Financeiro só com Visualizar vê o item; sem o Financeiro, não vê", () => {
    montarMenu(montarPermissoes({ financeiro: ["visualizar"] }));
    expect(linkDoMenu("Contas a pagar")?.getAttribute("href")).toBe("/financeiro/contas-pagar");
    act(() => raiz.unmount());
    raiz = createRoot(caixa);
    montarMenu(montarPermissoes({ ordens: ["visualizar"] }));
    expect(linkDoMenu("Contas a pagar")).toBeUndefined();
  });
});

describe("As abas das duas páginas", () => {
  it("a regra de entrada das duas páginas (Financeiro › Visualizar)", () => {
    expect(abasContasPagar(montarPermissoes({ financeiro: ["visualizar"] }), "OPERADOR")).toEqual(ABAS);
    expect(abasContasPagar(null, "ADMIN")).toEqual(ABAS);
    expect(abasContasPagar(montarPermissoes({ ordens: ["visualizar"] }), "OPERADOR")).toEqual([]);
  });

  it("as duas páginas passam as abas para a tela, que mostra a barra logo abaixo do cabeçalho", () => {
    const fonte = (f: string) => readFileSync(f, "utf8");
    for (const p of ["app/(dashboard)/financeiro/contas-pagar/page.tsx", "app/(dashboard)/financeiro/despesas-campo/page.tsx"]) {
      expect(fonte(p), p).toMatch(/abas=\{abasContasPagar\(u\.permissoes, u\.role(, exige \? .+? : null)?\)\}/);
    }
    for (const v of ["components/financeiro/contas-pagar-view.tsx", "components/financeiro/despesas-campo-view.tsx"]) {
      expect(fonte(v), v).toContain("<AbasDaTela abas={abas} />");
    }
  });
});
