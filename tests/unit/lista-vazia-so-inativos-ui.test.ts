// @vitest-environment happy-dom
/**
 * Lista vazia que não é de primeira vez: com todos inativos, "Nenhum ... cadastrado." é falso (a pessoa cadastra de novo o
 * que já existe); com filtro ligado, o vazio é do filtro e a saída é limpar.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";
import { fraseVazia } from "@/lib/listagem/frase-vazia";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
const nav = vi.hoisted(() => ({ sp: "", destino: [] as string[] }));
vi.mock("next/navigation", () => {
  const router = { push: (u: string) => nav.destino.push(u), refresh: () => {}, replace: (u: string) => nav.destino.push(u), back: () => {} };
  return { useRouter: () => router, usePathname: () => "/configuracoes/marcas", useSearchParams: () => new URLSearchParams(nav.sp) };
});

let root: Root | null = null;
let contagens = { ativos: 0, inativos: 0, todos: 0 };
beforeEach(() => {
  nav.sp = ""; nav.destino = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const corpo = String(url).startsWith("/api/cadastros/") ? { itens: [], total: 0, pagina: 1, porPagina: 50, contagens } : {};
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 40)); });
const texto = () => (document.body.textContent ?? "").replace(/\s+/g, " ");
async function montar(props: Record<string, unknown>) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { CadastroPadrao } = await import("@/components/cadastros/cadastro-padrao");
  const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(createElement(PermissoesProvider, { role: "ADMIN", permissoes: permissoesTotais(), children: createElement(CadastroPadrao, props as any) })); });
  await esperar();
}

describe("lista vazia só com inativos ou com filtro", () => {
  it("a frase", () => {
    expect(fraseVazia("veículo", { inativos: 0 })).toBe("Nenhum veículo cadastrado.");
    expect(fraseVazia("veículo", { inativos: 2 })).toBe("Nenhum veículo ativo.");
    expect(fraseVazia("equipe", { feminino: true, inativos: 1 })).toBe("Nenhuma equipe ativa.");
  });

  it("cadastro padrão: sem nenhum, cadastrada; com inativas, ativa", async () => {
    contagens = { ativos: 0, inativos: 0, todos: 0 };
    await montar({ entidade: "marcas" });
    expect(texto()).toContain("Nenhuma marca cadastrada.");
    act(() => root!.unmount()); document.body.innerHTML = "";
    contagens = { ativos: 0, inativos: 3, todos: 3 };
    await montar({ entidade: "marcas" });
    expect(texto()).toContain("Nenhuma marca ativa.");
    expect(texto()).not.toContain("Nenhuma marca cadastrada.");
  });

  it("com filtro da tela, o vazio é do filtro, e Limpar filtros tira o filtro do endereço", async () => {
    contagens = { ativos: 0, inativos: 0, todos: 0 }; nav.sp = "tipo=GESTOR&por=50";
    await montar({ entidade: "perfis-acesso" });
    expect(texto()).toContain("Nenhum resultado com estes filtros.");
    expect(texto()).not.toContain("cadastrado.");
    await act(async () => { document.querySelector<HTMLElement>("[data-limpar-sem-resultado]")!.click(); });
    expect(nav.destino.at(-1)).not.toContain("tipo=");
    expect(nav.destino.at(-1)).toContain("por=50");
  });
});
