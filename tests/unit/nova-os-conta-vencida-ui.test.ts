// @vitest-environment happy-dom
/**
 * Nova OS para cliente com conta vencida: o aviso aparece para quem vê os valores, sem bloquear a abertura. O servidor só manda
 * o valor a quem vê o financeiro do cliente (app/api/clientes/[id]/status-financeiro); sem o valor, nenhum aviso.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 60_000 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, refresh: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/ordens/nova", useSearchParams: () => new URLSearchParams("clienteId=c1"),
}));

let root: Root, caixa: HTMLDivElement, financeiro: Record<string, unknown>;
beforeEach(() => {
  window.history.replaceState(null, "", "/ordens/nova?clienteId=c1");
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const u = String(url).split("?")[0];
    const corpo = u === "/api/clientes/c1/status-financeiro" ? financeiro
      : u === "/api/escolha-cadastro" ? [{ valor: "c1", nome: "Mercado Exemplo", nomeFantasia: null, tipo: "Cliente", falta: false }] : [];
    return new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });
  }));
});
afterEach(() => { act(() => root?.unmount()); caixa?.remove(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });
async function abrir(permissoes = permissoesTotais()) {
  const [{ default: NovaOs }, { PermissoesProvider }] = await Promise.all([import("@/app/(dashboard)/ordens/nova/page"), import("@/components/providers/permissoes-provider")]);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes, children: createElement(NovaOs as any) })); });
  await act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 40)); });
}
const aviso = () => document.querySelector("[data-alerta-conta-vencida]");
const salvar = () => [...document.querySelectorAll<HTMLButtonElement>("button")].filter((b) => /^(Salvar|Criar|Abrir)/.test(b.textContent?.trim() ?? ""));

describe("Nova OS: cliente com conta vencida", () => {
  it("quem vê os valores lê quanto está vencido e abre as contas; salvar continua liberado", async () => {
    financeiro = { status: "INADIMPLENTE", valorVencido: 450, totalProximos30Dias: 0, perdas12m: null };
    await abrir();
    expect(aviso()?.textContent?.replace(/\s/g, " ")).toBe("Cliente com conta vencida: R$ 450,00 em aberto.Ver contas");
    expect(aviso()!.querySelector("a")!.getAttribute("href")).toBe("/financeiro/contas-receber?clienteId=c1&card=VENCIDO&periodo=todos");
    expect(salvar().length).toBeGreaterThan(0);
    expect(salvar().every((b) => !b.disabled)).toBe(true);
  });

  it("quem só vê as faturas lê o valor sem o link das contas", async () => {
    financeiro = { status: "INADIMPLENTE", valorVencido: 450, perdas12m: null };
    await abrir(montarPermissoes({ ordens: ["visualizar", "criar"], clientes: ["visualizar"], financeiro: ["medicoes"] }));
    expect(aviso()).toBeTruthy();
    expect(aviso()!.querySelector("a")).toBeNull();
  });

  it("sem o valor do servidor (quem não vê o financeiro) ou sem atraso, nenhum aviso", async () => {
    financeiro = { status: "INADIMPLENTE", perdas12m: null };
    await abrir(montarPermissoes({ ordens: ["visualizar", "criar"], clientes: ["visualizar"] }));
    expect(aviso()).toBeNull();
    act(() => root.unmount()); document.body.innerHTML = "";
    financeiro = { status: "ADIMPLENTE", valorVencido: 0, perdas12m: null };
    await abrir();
    expect(aviso()).toBeNull();
  });
});
