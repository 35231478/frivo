// @vitest-environment happy-dom
/**
 * Cobertura do operacional, VO-18: o "Novo equipamento" aberto com o local já escolhido (?unidadeId=, do PMOC,
 * da "Cadastrar condensadora" e da lista filtrada por local) contava o Local como preenchido, mas mostrava
 * Cliente e Local vazios. Aberto pela lista filtrada só por cliente, não levava o cliente.
 * Agora o cliente vem do local, e a lista filtrada por cliente abre o novo com ?clienteId=.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
  usePathname: () => "/equipamentos/novo", useSearchParams: () => new URLSearchParams(),
}));

let root: Root | null = null, caixa: HTMLDivElement;
const pedidos: string[] = [];
const json = (corpo: unknown) => new Response(JSON.stringify(corpo), { status: 200, headers: { "Content-Type": "application/json" } });

beforeAll(async () => {
  await Promise.all([import("@/components/forms/equipamento-form"), import("@/components/providers/permissoes-provider")]);
}, 120_000);
beforeEach(() => {
  pedidos.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    pedidos.push(url);
    if (url === "/api/unidades/u1") return json({ id: "u1", nome: "Matriz", clienteId: "c1" });
    if (url === "/api/clientes") return json([{ id: "c1", nome: "Hospital Santa Clara Ltda", nomeFantasia: "Hospital Santa Clara" }, { id: "c2", nome: "Colégio Aurora", nomeFantasia: null }]);
    if (url === "/api/unidades?clienteId=c1") return json([{ id: "u1", nome: "Matriz", clienteId: "c1" }, { id: "u2", nome: "Anexo", clienteId: "c1" }]);
    return json([]);
  }));
});
afterEach(async () => { await act(async () => root?.unmount()); caixa?.remove(); root = null; vi.unstubAllGlobals(); document.body.innerHTML = ""; });

const esperar = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise((r) => setTimeout(r, 30)); });
const texto = () => (caixa.textContent ?? "").replace(/\s+/g, " ");

async function montar(props: Record<string, unknown>) {
  const [{ EquipamentoForm }, { PermissoesProvider }] = await Promise.all([import("@/components/forms/equipamento-form"), import("@/components/providers/permissoes-provider")]);
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => {
    root!.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: createElement(EquipamentoForm, props) }));
  });
  await esperar();
}

describe("VO-18: Novo equipamento com o local ou o cliente já escolhido", () => {
  it("com ?unidadeId=, busca o local, escolhe o cliente dele e mostra os dois", async () => {
    await montar({ unidadeIdFixo: "u1" });
    expect(pedidos).toContain("/api/unidades/u1");
    expect(pedidos).toContain("/api/unidades?clienteId=c1");
    expect(texto()).toContain("Hospital Santa Clara");
    expect(texto()).toContain("Matriz");
    expect(texto()).not.toContain("Selecione um cliente primeiro");
  });

  it("com ?clienteId=, o cliente vem escolhido e o Local fica liberado", async () => {
    await montar({ clienteIdInicial: "c1" });
    expect(pedidos).not.toContain("/api/unidades/u1");
    expect(pedidos).toContain("/api/unidades?clienteId=c1");
    expect(texto()).toContain("Hospital Santa Clara");
    expect(texto()).not.toContain("Selecione um cliente primeiro");
  });

  it("sem nada escolhido, continua pedindo o cliente primeiro", async () => {
    await montar({});
    expect(pedidos.some((u) => u.startsWith("/api/unidades"))).toBe(false);
    expect(texto()).toContain("Selecione um cliente primeiro");
  });

  it("o Novo da lista leva o filtro: o local, ou o cliente quando não há local", async () => {
    const { hrefNovoEquipamento } = await import("@/app/(dashboard)/equipamentos/equipamentos-lista-client");
    expect(hrefNovoEquipamento({})).toBe("/equipamentos/novo");
    expect(hrefNovoEquipamento({ cliente: "c1" })).toBe("/equipamentos/novo?clienteId=c1");
    expect(hrefNovoEquipamento({ cliente: "c1", unidade: "u1" })).toBe("/equipamentos/novo?unidadeId=u1");
  });
});
