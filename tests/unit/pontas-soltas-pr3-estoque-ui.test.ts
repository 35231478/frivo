// @vitest-environment happy-dom
/**
 * PONTAS SOLTAS DO ESCRITÓRIO, PR 3: as telas num DOM de verdade (dados fictícios):
 *  - E12: salvar a equipe volta para a tela de origem que a página passou (sem origem: Colaboradores, como antes);
 *  - E13: checklist de veículo sem modelo ativo mostra o caminho para cadastrar, só para quem grava os modelos.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/equipes", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/link", async () => {
  const React = await import("react");
  return { default: ({ href, children, ...resto }: any) => React.createElement("a", { href, ...resto }, children) };
});
vi.mock("next-auth/react", () => ({ useSession: () => ({ data: null }), signOut: vi.fn() }));

let root: Root | undefined; let caixa: HTMLDivElement | undefined;
let pedidos: { url: string; metodo: string; corpo: any }[];
beforeEach(() => {
  pedidos = [];
  nav.push.mockClear(); nav.refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const metodo = init?.method ?? "GET";
    pedidos.push({ url: String(url), metodo, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    const corpo = metodo === "GET" ? [] : { id: "eq1" };
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { if (root) act(() => root!.unmount()); caixa?.remove(); root = undefined; vi.unstubAllGlobals(); });

const $ = <T extends Element = HTMLElement>(s: string) => caixa!.querySelector(s) as T | null;
const esperar = async (n = 6) => { for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 4)); }); };
async function montar(el: any, permissoes: any = permissoesTotais(), role = "OPERADOR") {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div"); document.body.appendChild(caixa);
  root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role, permissoes, children: el })); });
  await esperar();
}

describe("E12: salvar a equipe volta para a origem", () => {
  const EQUIPE = { id: "eq1", nome: "Equipe Norte", cor: "#0EA5E9", status: "ATIVA", liderId: null, membros: [], veiculos: [] };
  const salvar = async () => { await act(async () => { $("[data-salvar-equipe]")!.click(); }); await esperar(); };

  it("editando, vindo da lista /equipes: salva e volta para a lista", async () => {
    const { EquipeForm } = await import("@/components/forms/equipe-form");
    await montar(createElement(EquipeForm, { initialData: EQUIPE, voltarPara: "/equipes?inativas=1" }));
    await salvar();
    expect(pedidos.some((p) => p.metodo === "PUT" && p.url === "/api/equipes/eq1")).toBe(true);
    expect(nav.push).toHaveBeenCalledWith("/equipes?inativas=1");
  });

  it("sem origem: Colaboradores com a gaveta de equipes, como antes", async () => {
    const { EquipeForm } = await import("@/components/forms/equipe-form");
    await montar(createElement(EquipeForm, { initialData: EQUIPE }));
    await salvar();
    expect(nav.push).toHaveBeenCalledWith("/colaboradores?equipes=1");
  });
});

describe("E13: checklist sem modelo ativo", () => {
  const props = { veiculos: [{ id: "v1", placa: "ABC1D23", modelo: "Fiorino" }], templates: [], colaboradores: [] };
  const tela = async () => (await import("@/components/veiculos/checklist-preenchimento")).ChecklistPreenchimento;

  it("quem grava os modelos (Frota › gerenciar ou Configurações › gerenciar) vê o link para cadastrar", async () => {
    for (const perm of [{ veiculos: ["visualizar", "checklist", "gerenciar"] }, { veiculos: ["visualizar", "checklist"], configuracoes: ["visualizar", "gerenciar"] }]) {
      await montar(createElement(await tela(), props), montarPermissoes(perm as any));
      expect($("[data-modelo-checklist]")!.textContent).toBe("Nenhum modelo ativo");
      const link = $<HTMLAnchorElement>("[data-link-modelos-checklist]");
      expect(link?.getAttribute("href"), JSON.stringify(perm)).toBe("/configuracoes/checklists-veiculo");
      act(() => root!.unmount()); caixa!.remove(); root = undefined;
    }
  });

  it("quem só preenche: o aviso, sem link", async () => {
    await montar(createElement(await tela(), props), montarPermissoes({ veiculos: ["visualizar", "checklist"] }));
    expect($("[data-modelo-checklist]")!.textContent).toBe("Nenhum modelo ativo");
    expect($("[data-link-modelos-checklist]")).toBeNull();
  });

  it("com modelo ativo: nada de link", async () => {
    const modelo = { id: "m1", nome: "Diário", frequencia: "DIARIA", itens: [] };
    await montar(createElement(await tela(), { ...props, templates: [modelo] }), permissoesTotais(), "ADMIN");
    expect($("[data-link-modelos-checklist]")).toBeNull();
  });
});
