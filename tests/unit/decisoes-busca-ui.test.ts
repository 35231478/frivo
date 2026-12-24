// @vitest-environment happy-dom
/**
 * Auditoria 05/12, D1 — a busca do topo na tela (o servidor é um substituto; a regra e o banco estão em
 * decisoes-busca-pg):
 *  - digitar busca em /api/busca e mostra os grupos com o título do módulo; o primeiro já vem escolhido;
 *  - setas sobem e descem, Enter abre o escolhido (a ficha), Esc fecha;
 *  - sem resultado: mensagem; erro: mensagem e "Tentar de novo"; 1 letra: pede 2 e não consulta;
 *  - no celular (390 px) a lupa abre o campo por cima do topo, e o Esc fecha;
 *  - no cabeçalho o campo só aparece para quem vê ao menos um grupo (permissão e módulo ligado).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next-auth/react", () => ({ signOut: () => {}, useSession: () => ({ data: null, update: vi.fn() }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: () => {}, replace: vi.fn(), back: () => {} }),
  usePathname: () => "/dashboard", useSearchParams: () => new URLSearchParams(""),
}));

const GRUPOS = [
  { id: "clientes", titulo: "Clientes", itens: [{ id: "c1", rotulo: "Polar Refrigeração", detalhe: "11.222.333/0001-81", href: "/clientes/c1" }] },
  { id: "ordens", titulo: "Ordens de serviço", itens: [
    { id: "os1", rotulo: "OS 101", detalhe: "Polar Refrigeração", href: "/ordens/os1" },
    { id: "os2", rotulo: "OS 102", detalhe: "Polar Refrigeração", href: "/ordens/os2" },
  ] },
];

let root: Root | undefined;
let responder: (url: string) => Response;
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { "content-type": "application/json" } });
beforeEach(() => {
  nav.push.mockReset();
  responder = (url) => (url.startsWith("/api/busca") ? json({ grupos: GRUPOS }) : json({}));
  vi.stubGlobal("fetch", vi.fn(async (url: string) => responder(String(url))));
});
afterEach(() => { if (root) act(() => root!.unmount()); root = undefined; vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = (ms = 0) => act(async () => { await new Promise((r) => setTimeout(r, ms)); for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const $$ = (sel: string) => [...document.querySelectorAll(sel)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const campo = () => $<HTMLInputElement>("[data-busca-global-campo]")!;
const buscas = () => (vi.mocked(fetch).mock.calls as any[]).map(([u]) => String(u)).filter((u) => u.startsWith("/api/busca"));

async function montar(el: ReactElement) {
  const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(el); });
  await esperar();
}
async function digitar(v: string) {
  await act(async () => {
    const el = campo();
    el.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await esperar(350); // a espera da digitação (300 ms) e a resposta
}
const tecla = (key: string, el: Element = campo()) => act(async () => { el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true })); });
const escolhido = () => txt($("[data-busca-global-item][aria-selected='true']"));

async function busca() {
  const { BuscaGlobal } = await import("@/components/layout/busca-global");
  await montar(createElement(BuscaGlobal));
}

describe("D1 — busca do topo: digitar, teclado e mensagens", () => {
  it("digitar busca em /api/busca e mostra os grupos com o título do módulo; o primeiro já vem escolhido", async () => {
    await busca();
    expect($("[data-busca-global-painel]")).toBeNull();
    await digitar("polar");
    expect(buscas()).toEqual(["/api/busca?q=polar"]);
    expect($$("[data-busca-global-grupo]").map((g) => g.getAttribute("data-busca-global-grupo"))).toEqual(["clientes", "ordens"]);
    expect(txt($("[data-busca-global-grupo='ordens']"))).toContain("Ordens de serviço");
    expect($$("[data-busca-global-item]").map((a) => a.getAttribute("href"))).toEqual(["/clientes/c1", "/ordens/os1", "/ordens/os2"]);
    expect(escolhido()).toContain("Polar Refrigeração");
    expect(campo().getAttribute("aria-expanded")).toBe("true");
  });

  it("setas sobem e descem nos resultados (entre grupos) e Enter abre o escolhido", async () => {
    await busca();
    await digitar("polar");
    await tecla("ArrowDown");
    expect(escolhido()).toContain("OS 101");
    await tecla("ArrowDown");
    await tecla("ArrowDown"); // no último, fica
    expect(escolhido()).toContain("OS 102");
    await tecla("ArrowUp");
    expect(escolhido()).toContain("OS 101");
    await tecla("Enter");
    expect(nav.push).toHaveBeenCalledWith("/ordens/os1");
    expect($("[data-busca-global-painel]")).toBeNull();
    expect(campo().value).toBe("");
  });

  it("Esc fecha os resultados; a seta reabre", async () => {
    await busca();
    await digitar("polar");
    expect($("[data-busca-global-painel]")).not.toBeNull();
    await tecla("Escape");
    expect($("[data-busca-global-painel]")).toBeNull();
    await tecla("Enter"); // fechado, Enter não abre nada
    expect(nav.push).not.toHaveBeenCalled();
    await tecla("ArrowDown");
    expect($("[data-busca-global-painel]")).not.toBeNull();
  });

  it("sem resultado: mensagem clara com o termo", async () => {
    responder = (url) => (url.startsWith("/api/busca") ? json({ grupos: [] }) : json({}));
    await busca();
    await digitar("xyz");
    expect(txt($("[data-busca-global-vazio]"))).toBe("Nenhum resultado para “xyz”.Limpar pesquisa");
    await tecla("Enter");
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("erro do servidor: mensagem e 'Tentar de novo', que busca outra vez", async () => {
    let falhar = true;
    responder = (url) => (url.startsWith("/api/busca") ? (falhar ? json({ erro: "x" }, 500) : json({ grupos: GRUPOS })) : json({}));
    await busca();
    await digitar("polar");
    expect(txt($("[data-busca-global-erro] p"))).toBe("Não foi possível pesquisar.");
    expect(txt($("[data-busca-global-erro] button"))).toBe("Tentar de novo");
    falhar = false;
    await act(async () => { $$("[data-busca-global-erro] button")[0].click(); });
    await esperar(350);
    expect($("[data-busca-global-erro]")).toBeNull();
    expect($$("[data-busca-global-item]")).toHaveLength(3);
    expect(buscas()).toHaveLength(2);
  });

  it("uma letra só: pede ao menos 2 e não consulta o servidor", async () => {
    await busca();
    await digitar("p");
    expect(txt($("[data-busca-global-aviso]"))).toBe("Digite ao menos 2 letras.");
    expect(buscas()).toEqual([]);
  });
});

describe("D1 — celular (390 px)", () => {
  it("a lupa abre o campo por cima do topo, em largura cheia; Esc fecha", async () => {
    await busca();
    const lupa = $("[data-busca-global-lupa]")!;
    expect(lupa.getAttribute("aria-label")).toBe("Pesquisar");
    expect(lupa.className).toContain("md:hidden");
    const caixa = () => $("[data-busca-global-caixa]")!;
    // fechado: escondido no celular, sempre visível do md para cima
    expect(caixa().className.split(" ")).toEqual(expect.arrayContaining(["hidden", "md:block"]));
    await act(async () => { lupa.click(); });
    await esperar();
    expect(caixa().className.split(" ")).toEqual(expect.arrayContaining(["fixed", "inset-x-4", "max-md:top-[calc(0.75rem+var(--area-segura-topo))]"]));
    expect(caixa().className.split(" ")).not.toContain("hidden");
    expect(campo().className).toContain("w-full"); // ocupa a largura da tela, sem rolagem lateral
    expect(campo().className).toContain("text-base"); // 16 px: o iOS não dá zoom ao focar
    await digitar("polar");
    expect($$("[data-busca-global-item]")).toHaveLength(3);
    await tecla("Escape");
    expect(caixa().className.split(" ")).toContain("hidden");
    expect($("[data-busca-global-painel]")).toBeNull();
  });
});

describe("D1 — no cabeçalho: só para quem vê ao menos um grupo", () => {
  async function cabecalho(permissoes: Permissoes, desligados: string[] = []) {
    const { Header } = await import("@/components/layout/header");
    const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
    const { ModulosProvider } = await import("@/components/providers/modulos-provider");
    const sessao = { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId: "e1", role: "OPERADOR", permissoes }, expires: "2099-01-01T00:00:00Z" };
    await montar(createElement(ModulosProvider, { desligados } as any,
      createElement(PermissoesProvider, { role: "OPERADOR", permissoes } as any, createElement(Header, { session: sessao, avatarUrl: null } as any))));
  }

  it("com Clientes › visualizar: o campo aparece e busca de verdade", async () => {
    await cabecalho(montarPermissoes({ clientes: ["visualizar"] }));
    expect(campo().placeholder).toBe("Pesquisar...");
    await digitar("polar");
    expect(buscas()).toEqual(["/api/busca?q=polar"]);
  });

  it("sem nenhum dos quatro módulos: sem campo", async () => {
    await cabecalho(montarPermissoes({ financeiro: ["visualizar"] }));
    expect($("[data-busca-global]")).toBeNull();
  });

  it("só Equipamentos e Orçamentos, com os dois módulos desligados: sem campo", async () => {
    const p = montarPermissoes({ equipamentos: ["visualizar"], orcamentos: ["visualizar"] });
    await cabecalho(p, ["equipamentos", "orcamentos"]);
    expect($("[data-busca-global]")).toBeNull();
    if (root) act(() => root!.unmount());
    document.body.innerHTML = "";
    await cabecalho(p, ["equipamentos"]);
    expect($("[data-busca-global]")).not.toBeNull();
  });
});
