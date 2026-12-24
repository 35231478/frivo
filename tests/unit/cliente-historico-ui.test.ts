// @vitest-environment happy-dom
/** Histórico do cliente (24/12): o ano de visitas do contrato fica recolhido, e a última feita aparece sem procurar. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
let root: Root | null = null;
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ""; vi.unstubAllGlobals(); });
const todos = (s: string) => [...document.querySelectorAll(s)] as HTMLElement[];
const a = (numero: string, status: string, quando: string) => ({ id: numero, status, quando, semHorario: false, responsavel: { nome: "Rafael Moura", avatar: null }, tipo: "Manutenção preventiva", os: { id: `id-${numero}`, numero } });
const futuras = Array.from({ length: 12 }, (_, i) => a(`OS-F${i}`, "AGENDADA", new Date(Date.UTC(2099, i, 10, 11)).toISOString()));

async function montar(atividades: unknown[]) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ atividades }), { status: 200 })));
  const { AtividadesDoCliente } = await import("@/components/clientes/atividades-cliente");
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => { root!.render(createElement(AtividadesDoCliente, { clienteId: "c1", ativo: true })); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const numeros = (s: string) => todos(`${s} [data-abrir-os]`).map((e) => e.dataset.abrirOs);

describe("Próximas e Feitas", () => {
  it("três próximas à vista e, logo abaixo, a última feita; Ver todas abre o resto", async () => {
    await montar([...futuras, a("OS-1273", "CONCLUIDA", "2026-11-10T13:30:00Z"), a("OS-1274", "CONCLUIDA", "2026-12-10T13:30:00Z"), a("OS-9", "CANCELADA", "2026-12-01T13:30:00Z")]);
    expect(numeros("[data-atividades-proximas]")).toEqual(["OS-F0", "OS-F1", "OS-F2"]);
    expect(numeros("[data-atividades-feitas]")).toEqual(["OS-1274", "OS-1273"]);
    expect(numeros("[data-atividades-canceladas]")).toEqual(["OS-9"]);
    await act(async () => { todos("[data-ver-proximas]")[0].click(); });
    expect(numeros("[data-atividades-proximas]")).toHaveLength(12);
  });
  it("a que passou do dia sem ninguém começar diz Atrasada; sem nenhuma feita, a tela diz", async () => {
    await montar([a("OS-1", "AGENDADA", "2020-01-10T13:30:00Z")]);
    expect(todos("[data-atividades-proximas]")[0].textContent).toContain("Atrasada");
    expect(todos("[data-atividades-feitas]")[0].textContent).toContain("Nenhuma visita concluída ainda.");
  });
});
