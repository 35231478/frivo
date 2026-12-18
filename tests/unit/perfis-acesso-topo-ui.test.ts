// @vitest-environment happy-dom
/**
 * Equipes › Perfis de acesso no cabeçalho padrão das listas: título com o ⓘ, total e busca numa linha; Tipo no painel
 * de Filtros (com etiqueta), Atualizar no Mais ações, Novo perfil de acesso como o primário padrão; as abas Ativos /
 * Inativos / Todos logo abaixo. A gaveta de Configurações (sem título) segue com a barra de sempre.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ replace: vi.fn(), qs: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: nav.replace, back: () => {} }),
  usePathname: () => "/perfis-acesso", useSearchParams: () => new URLSearchParams(nav.qs),
}));

const RAIZ = path.resolve(__dirname, "../..");
const fonte = (p: string) => fs.readFileSync(path.join(RAIZ, p), "utf8");

let root: Root | null = null;
let caixa: HTMLDivElement;
let leituras: string[];
const PERFIS = [
  { id: "p1", nome: "Supervisor", tipo: "SUPERVISOR", cor: "#3366ff", descricao: "Acompanha a equipe", ativo: true, padraoSistema: false, permissoes: {}, _count: { usuarios: 1, colaboradores: 2 } },
  { id: "p2", nome: "Técnico", tipo: "TECNICO", cor: "#22aa55", descricao: null, ativo: true, padraoSistema: true, permissoes: {}, _count: { usuarios: 0, colaboradores: 5 } },
];
beforeEach(() => {
  leituras = []; nav.replace.mockClear(); nav.qs = "";
  try { window.localStorage.clear(); } catch { /* sem armazenamento */ }
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const u = new URL(String(url), "http://localhost");
    if (u.searchParams.has("pagina")) leituras.push(u.search);
    const corpo = u.searchParams.get("sugestoes") === "1" ? { sugestoes: [] }
      : /^\/api\/cadastros\/[^/]+$/.test(u.pathname) && u.searchParams.has("pagina")
        ? { itens: PERFIS, total: PERFIS.length, pagina: 1, porPagina: 50, contagens: { ativos: 2, inativos: 1, todos: 3 } }
        : [];
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
});
afterEach(() => { act(() => root?.unmount()); root = null; caixa.parentNode?.removeChild(caixa); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
async function montar(el: ReactElement) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: el })); });
  await esperar();
}
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const $$ = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const txt = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const ultimaUrl = () => String(nav.replace.mock.calls.at(-1)?.[0] ?? "");

describe("Perfis de acesso: o alto da lista em página inteira", () => {
  it("título com o ⓘ, total, busca, Filtros, Mais ações e Novo numa linha; as abas embaixo", async () => {
    const { PerfisAcessoTela } = await import("@/components/cadastros/telas/perfis-acesso");
    await montar(createElement(PerfisAcessoTela, { titulo: "Perfis de acesso" }));
    const topo = $("[data-cabecalho-lista]")!;
    expect(txt(topo.querySelector("h1"))).toBe("Perfis de acesso");
    expect(txt(topo.querySelector("[data-total-lista]"))).toBe("2");
    expect(topo.querySelector("[data-busca-lista] input")).toBeTruthy();
    expect(topo.querySelector("[data-abrir-filtros]")).toBeTruthy();
    expect(topo.querySelector("[data-mais-acoes]")).toBeTruthy();
    const novo = topo.querySelector("[data-acao='novo-cadastro']")!;
    expect(novo.className).toContain("btn-primary");
    expect(novo.getAttribute("title")).toBe("Novo perfil de acesso");
    // as abas seguem (fora do cabeçalho); o Tipo e o Atualizar saíram da barra solta
    expect(txt(document.body)).toContain("Inativos");
    expect(topo.querySelector("[data-filtro-vinculo]")).toBeNull();
    expect($("[data-atualizar-cadastro]")).toBeNull();
    expect($$("tr[data-linha]")).toHaveLength(2);
  });

  it("Atualizar no Mais ações relê a lista; Novo abre o formulário", async () => {
    const { PerfisAcessoTela } = await import("@/components/cadastros/telas/perfis-acesso");
    await montar(createElement(PerfisAcessoTela, { titulo: "Perfis de acesso" }));
    const antes = leituras.length;
    await clicar($("[data-mais-acoes]"));
    await clicar($("[data-atualizar-cadastro]"));
    expect(leituras.length).toBe(antes + 1);
    await clicar($("[data-acao='novo-cadastro']"));
    expect($("[role='dialog']")).toBeTruthy();
  });

  it("Tipo vira etiqueta e o X tira; o painel tem o select do Tipo", async () => {
    nav.qs = "tipo=SUPERVISOR";
    const { PerfisAcessoTela } = await import("@/components/cadastros/telas/perfis-acesso");
    await montar(createElement(PerfisAcessoTela, { titulo: "Perfis de acesso" }));
    expect($$("[data-etiqueta-filtro]").map(txt)).toEqual(["Tipo: Supervisor"]);
    await clicar($("[data-tirar-etiqueta='tipo']"));
    expect(ultimaUrl()).not.toContain("tipo=");
    await clicar($("[data-abrir-filtros]"));
    expect($("[data-cartao-filtro='tipo'] select[data-filtro-vinculo='tipo']")).toBeTruthy();
  });

  it("sem título (a gaveta de Configurações): a barra de sempre, com Atualizar e o Tipo à vista", async () => {
    const { PerfisAcessoTela } = await import("@/components/cadastros/telas/perfis-acesso");
    await montar(createElement(PerfisAcessoTela, {}));
    expect($("[data-cabecalho-lista]")).toBeNull();
    expect($("[data-atualizar-cadastro]")).toBeTruthy();
    expect($("[data-filtro-vinculo='tipo']")).toBeTruthy();
    // EQ-06: a página inteira saiu; /perfis-acesso leva à gaveta
    expect(fonte("app/(dashboard)/perfis-acesso/page.tsx")).toContain('redirect(hrefSecaoConfig("perfis"))');
  });
});
