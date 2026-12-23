// @vitest-environment happy-dom
/**
 * Junção de 16/12 "Separar e devolver": A separar (/estoque/separacao) e A devolver (/estoque/devolucao) são as duas
 * filas de OS de quem separa material, abas da mesma tela. As rotas e a permissão (Estoque › Separar material, só a
 * ação) continuam as mesmas; o menu tem um item só, que acende nas duas rotas (e não em "Situação de estoque", /estoque).
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { Sidebar } from "@/components/layout/sidebar";
import { AbasDaTela } from "@/components/layout/abas-da-tela";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
let rota = "/dashboard";
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => rota,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", () => ({ confirmar: async () => true, toast: () => {} }));

let caixa: HTMLDivElement;
let raiz: Root;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } })));
  localStorage.clear();
  rota = "/dashboard";
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  raiz = createRoot(caixa);
});
afterEach(() => {
  act(() => raiz.unmount());
  caixa.remove();
  vi.unstubAllGlobals();
});

const sessao = (permissoes: Permissoes, role = "OPERADOR") =>
  ({ user: { id: "u1", name: "Gabi", email: "g@x.com", empresaId: "e1", role, permissoes, perfilNome: "Almoxarife", empresaNome: "Clima Total" } }) as any;
const links = () => [...caixa.querySelectorAll("nav a")] as HTMLAnchorElement[];
const link = (rotulo: string) => links().find((a) => a.textContent?.trim() === rotulo);
const botao = (rotulo: string) => [...caixa.querySelectorAll("button")].find((b) => b.textContent?.trim() === rotulo) as HTMLButtonElement | undefined;

function montarMenu(permissoes: Permissoes, role?: string) {
  act(() => { raiz.render(createElement(ModulosProvider as any, { desligados: [] }, createElement(Sidebar as any, { session: sessao(permissoes, role), variant: "desktop" }))); });
  // o grupo Estoque abre sozinho quando a rota ativa é dele; fora dele, abre na mão
  if (!link("Separar e devolver")) { const b = botao("Estoque"); if (b) act(() => { b.click(); }); }
}
const ativo = () => links().filter((a) => a.getAttribute("aria-current") === "page").map((a) => a.textContent!.trim());

describe("Separar e devolver: um item só no menu", () => {
  it("o item aparece uma vez, abre A separar, e os itens separados de antes não existem mais", () => {
    montarMenu(permissoesTotais(), "ADMIN");
    const rotulos = links().map((a) => a.textContent!.trim());
    expect(rotulos.filter((r) => r === "Separar e devolver")).toHaveLength(1);
    expect(rotulos).not.toContain("A separar");
    expect(rotulos).not.toContain("A devolver");
    expect(link("Separar e devolver")!.getAttribute("href")).toBe("/estoque/separacao");
    expect(links().some((a) => a.getAttribute("href") === "/estoque/devolucao")).toBe(false);
  });

  it("quem só separa material (sem ver o estoque) vê o item, e não Situação de estoque", () => {
    montarMenu(montarPermissoes({ estoque: ["separar"] }));
    expect(link("Separar e devolver")!.getAttribute("href")).toBe("/estoque/separacao");
    expect(link("Situação de estoque")).toBeUndefined();
  });

  it("quem não separa material não vê o item", () => {
    montarMenu(montarPermissoes({ estoque: ["visualizar"] }));
    expect(link("Situação de estoque")).toBeTruthy();
    expect(link("Separar e devolver")).toBeUndefined();
  });

  it.each(["/estoque/separacao", "/estoque/separacao/os1", "/estoque/devolucao", "/estoque/devolucao/os1"])(
    "em %s acende Separar e devolver, e não Situação de estoque (/estoque)",
    (r) => {
      rota = r;
      montarMenu(permissoesTotais(), "ADMIN");
      expect(ativo()).toEqual(["Separar e devolver"]);
    },
  );

  it("em /estoque continua acendendo Situação de estoque", () => {
    rota = "/estoque";
    montarMenu(permissoesTotais(), "ADMIN");
    expect(ativo()).toEqual(["Situação de estoque"]);
  });
});

describe("AbasDaTela", () => {
  const abas = [{ href: "/estoque/separacao", label: "A separar (2)" }, { href: "/estoque/devolucao", label: "A devolver (1)" }];

  it("duas abas: a da rota atual (ou de dentro dela) fica com aria-current", () => {
    rota = "/estoque/devolucao";
    act(() => { raiz.render(createElement(AbasDaTela, { abas })); });
    const as = [...caixa.querySelectorAll("[data-abas-da-tela] a")];
    expect(as.map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("aria-current")])).toEqual([
      ["A separar (2)", "/estoque/separacao", null],
      ["A devolver (1)", "/estoque/devolucao", "page"],
    ]);
  });

  it("com uma aba só, a barra não aparece", () => {
    act(() => { raiz.render(createElement(AbasDaTela, { abas: abas.slice(0, 1) })); });
    expect(caixa.querySelector("[data-abas-da-tela]")).toBeNull();
  });
});

describe("as duas listas mostram as abas (as telas da OS não)", () => {
  const fonte = (p: string) => readFileSync(p, "utf8");
  it.each([
    ["app/(dashboard)/estoque/separacao/page.tsx", "contarFilaDevolucao(u.empresaId, escopo)"],
    ["app/(dashboard)/estoque/devolucao/page.tsx", "contarFilaSeparacao(u.empresaId, escopo)"],
  ])("%s", (arquivo, contagem) => {
    const f = fonte(arquivo);
    expect(f).toContain("<AbasDaTela abas={[{ href: \"/estoque/separacao\", label: `A separar (");
    expect(f).toContain("{ href: \"/estoque/devolucao\", label: `A devolver (");
    expect(f).toContain(contagem);
    // a permissão de entrar continua a mesma
    expect(f).toContain('if (!pode(u.permissoes, "estoque", "separar", u.role)) redirect("/sem-permissao");');
  });
  it.each(["app/(dashboard)/estoque/separacao/[osId]/page.tsx", "app/(dashboard)/estoque/devolucao/[osId]/page.tsx"])("%s sem abas", (arquivo) => {
    expect(fonte(arquivo)).not.toContain("AbasDaTela");
  });
});
