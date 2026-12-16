// @vitest-environment happy-dom
/**
 * Junção de 16/12: Pendências (/pendencias, o que precisa de ação hoje) e Pendências técnicas (/ocorrencias, o painel
 * A34) viram as duas abas da mesma tela. As rotas ficam; o menu tem um item só ("Pendências"), que acende nas duas e
 * leva a aba técnica só para quem trata algum tipo, com o painel ligado.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ModulosProvider } from "@/components/providers/modulos-provider";
import { Sidebar } from "@/components/layout/sidebar";
import { AbasDaTela } from "@/components/layout/abas-da-tela";
import { montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
const rota = vi.hoisted(() => ({ atual: "/dashboard" }));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => rota.atual,
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/components/ui/avisos", () => ({ confirmar: async () => true, toast: () => {} }));

let caixa: HTMLDivElement;
let raiz: Root;
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } })));
  localStorage.clear();
  rota.atual = "/dashboard";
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
  ({ user: { id: "u1", name: "Gabi", email: "g@x.com", empresaId: "e1", role, permissoes, perfilNome: "Gestor", empresaNome: "Clima Total" } }) as any;
const links = () => [...caixa.querySelectorAll("a")] as HTMLAnchorElement[];
const comRotulo = (rotulo: string) => links().filter((a) => a.textContent?.trim() === rotulo);

function menu(permissoes: Permissoes, role?: string, rotasDesligadas: string[] = []) {
  act(() => { raiz.render(createElement(ModulosProvider as any, { desligados: [], rotasDesligadas }, createElement(Sidebar as any, { session: sessao(permissoes, role), variant: "desktop" }))); });
}

const SO_TECNICAS = () => montarPermissoes({ ocorrencias: ["tratarReclamacao"] } as any);

describe("AbasDaTela", () => {
  it("duas abas: a da rota atual com aria-current", () => {
    rota.atual = "/ocorrencias";
    act(() => { raiz.render(createElement(AbasDaTela, { abas: [{ href: "/pendencias", label: "Pendências" }, { href: "/ocorrencias", label: "Pendências técnicas" }] })); });
    const abas = [...caixa.querySelectorAll("[data-abas-da-tela] a")] as HTMLAnchorElement[];
    expect(abas.map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("aria-current")])).toEqual([
      ["Pendências", "/pendencias", null],
      ["Pendências técnicas", "/ocorrencias", "page"],
    ]);
  });

  it("uma aba só: a barra não aparece", () => {
    rota.atual = "/pendencias";
    act(() => { raiz.render(createElement(AbasDaTela, { abas: [{ href: "/pendencias", label: "Pendências" }] })); });
    expect(caixa.querySelector("[data-abas-da-tela]")).toBeNull();
  });
});

describe("Menu: Pendências e Pendências técnicas num item só", () => {
  it("um item Pendências, para /pendencias; o item Pendências técnicas não existe mais", () => {
    menu(permissoesTotais(), "ADMIN");
    expect(comRotulo("Pendências").map((a) => a.getAttribute("href"))).toEqual(["/pendencias"]);
    expect(comRotulo("Pendências técnicas")).toEqual([]);
    expect(links().some((a) => a.getAttribute("href") === "/ocorrencias")).toBe(false);
  });

  it("acende em /pendencias e em /ocorrencias (e nas rotas de baixo)", () => {
    for (const r of ["/pendencias", "/ocorrencias", "/ocorrencias/x"]) {
      rota.atual = r;
      menu(permissoesTotais(), "ADMIN");
      expect(comRotulo("Pendências")[0].getAttribute("aria-current"), r).toBe("page");
    }
  });

  it("quem só trata um tipo de pendência técnica vê o item, e ele acende no painel técnico", () => {
    rota.atual = "/ocorrencias";
    menu(SO_TECNICAS());
    const [item] = comRotulo("Pendências");
    expect(item.getAttribute("href")).toBe("/pendencias");
    expect(item.getAttribute("aria-current")).toBe("page");
  });

  it("painel técnico desligado na empresa: o item segue, só para /pendencias", () => {
    menu(permissoesTotais(), "ADMIN", ["/ocorrencias"]);
    expect(comRotulo("Pendências").map((a) => a.getAttribute("href"))).toEqual(["/pendencias"]);
  });
});

describe("As duas páginas mostram a barra com as abas que a pessoa pode abrir", () => {
  const fonte = (p: string) => readFileSync(path.resolve(__dirname, "../..", p), "utf8");
  it("/pendencias: a aba técnica pela mesma regra da página /ocorrencias (trata algum tipo e painel ligado)", () => {
    const f = fonte("app/(dashboard)/pendencias/page.tsx");
    expect(f).toMatch(/tiposQuePodeTratar\(u\.permissoes as Permissoes, u\.role\)\.length > 0 && \(await ocorrenciasLigadas\(u\.empresaId\)\)/);
    expect(f).toContain("<AbasDaTela abas={abas} />");
  });
  it("/ocorrencias: as duas abas (Pendências não tem portão)", () => {
    const f = fonte("app/(dashboard)/ocorrencias/page.tsx");
    expect(f).toContain('<AbasDaTela abas={[{ href: "/pendencias", label: "Pendências" }, { href: "/ocorrencias", label: "Pendências técnicas" }]} />');
  });
});
