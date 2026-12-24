// @vitest-environment happy-dom
/**
 * O menu de ações da linha da lista de PMOC: cada item só para quem pode, o Enviar apagado com o motivo no rascunho, e
 * as janelas do plano aberto (Enviar, Inativar com as OS futuras) abrindo a partir da lista.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: vi.fn(), back: () => {} }),
  usePathname: () => "/pmoc", useSearchParams: () => new URLSearchParams(),
}));

let root: Root;
let pedidos: string[] = [];
let futuras: unknown[] = [];
const json = (d: unknown) => new Response(JSON.stringify(d), { status: 200, headers: { "Content-Type": "application/json" } });
beforeEach(() => {
  pedidos = []; futuras = []; nav.push.mockClear(); nav.refresh.mockClear();
  vi.stubGlobal("fetch", vi.fn(async (url: string, o?: RequestInit) => {
    pedidos.push(`${o?.method ?? "GET"} ${url}`);
    if (url.endsWith("/futuras")) return json({ ordens: futuras, podeCancelar: true });
    if (url.endsWith("/copia")) return json({ id: "p2" });
    return json({ bloqueios: [], avisos: [], ok: true });
  }));
});
afterEach(() => { act(() => root?.unmount()); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 0)); });
const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
const clicar = async (el: Element | null | undefined) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); await esperar(); };
const itens = () => [...document.querySelectorAll("[data-menu-acoes] [data-item]")].map((e) => e.getAttribute("data-item"));
const PLANO = { id: "p1", nome: "PMOC Fictício", status: "PUBLICADO", ativo: true, dataInicio: "2026-01-01", dataExpiracao: "2099-12-31" };

async function abrir(acoes: string[], plano: Partial<typeof PLANO> = {}) {
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  const { AcoesLinhaPmoc } = await import("@/components/pmoc/acoes-linha-pmoc");
  const caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: montarPermissoes({ pmoc: acoes as any }),
      children: createElement(AcoesLinhaPmoc, { plano: { ...PLANO, ...plano }, destino: { contato: "Ana", whatsapp: "62999990000", email: "ana@exemplo.test" } }) } as any));
  });
  await clicar($("[data-acoes-pmoc='p1'] [data-acao='menu']"));
}

describe("PMOC: o menu de ações da linha", () => {
  it("quem só visualiza vê e baixa o documento", async () => {
    await abrir(["visualizar"]);
    expect(itens()).toEqual(["visualizar", "ver", "baixar"]);
    expect($("[data-item='ver']")!.getAttribute("href")).toBe("/api/pmocs/p1/documento?inline=1");
  });
  it("com todas as permissões, as ações do plano aberto; inativo troca Inativar por Reativar", async () => {
    await abrir(["visualizar", "criar", "editar", "excluir"]);
    expect(itens()).toEqual(["editar", "ver", "baixar", "enviar", "renovar", "copiar", "inativar", "excluir"]);
    act(() => root.unmount()); document.body.innerHTML = "";
    await abrir(["visualizar", "criar", "editar", "excluir"], { ativo: false });
    expect(itens()).toContain("reativar");
    expect(itens()).not.toContain("inativar");
  });
  it("Enviar abre a janela com o destino; no rascunho fica apagado, com o motivo", async () => {
    await abrir(["visualizar", "editar"]);
    await clicar($("[data-item='enviar']"));
    expect($("[data-modal-enviar]")!.closest("[data-acoes-pmoc]")).toBeNull(); // fora da célula presa
    expect($("[data-destino-envio]")!.textContent).toContain("ana@exemplo.test");
    act(() => root.unmount()); document.body.innerHTML = "";
    await abrir(["visualizar", "editar"], { status: "RASCUNHO" });
    expect($("[data-item='enviar']")!.getAttribute("title")).toBe("Publique o plano antes de enviar ao cliente.");
    expect($("[data-item='enviar']")!.hasAttribute("data-desabilitado")).toBe(true);
  });
  it("Criar cópia abre a cópia", async () => {
    await abrir(["visualizar", "criar"]);
    await clicar($("[data-item='copiar']"));
    expect(pedidos).toContain("POST /api/pmocs/p1/copia");
    expect(nav.push).toHaveBeenCalledWith("/pmoc/p2?copia=1");
  });
  it("Inativar mostra as OS futuras que sobraram antes de a linha sair da lista; sem nenhuma, só atualiza", async () => {
    const inativar = async () => {
      await abrir(["visualizar", "editar", "excluir"]);
      await clicar($("[data-item='inativar']"));
      await clicar([...document.querySelectorAll("[data-modal] button")].filter((b) => b.textContent?.trim() === "Sim, inativar").at(-1));
      await esperar();
    };
    await inativar();
    expect(pedidos).toContain("DELETE /api/pmocs/p1");
    expect(nav.refresh).toHaveBeenCalled();
    expect($("[data-modal-futuras]")).toBeNull();
    act(() => root.unmount()); document.body.innerHTML = ""; nav.refresh.mockClear();
    futuras = [{ id: "o1", numero: "OS-1", data: "2027-01-10", equipamentos: 2, local: "Matriz" }];
    await inativar();
    expect($("[data-modal-futuras='inativado']")).not.toBeNull();
    expect(nav.refresh).not.toHaveBeenCalled();
  });
});
