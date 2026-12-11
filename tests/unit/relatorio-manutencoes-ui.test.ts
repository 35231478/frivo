// @vitest-environment happy-dom
/**
 * Relatório de manutenções (Contratos) aberto pela página Relatórios (decisão 2): a seta volta para a página e a troca
 * de mês guarda a origem; aberto pelo Contratos, a seta volta para os contratos, como antes.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { permissoesTotais } from "@/lib/permissoes";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push, refresh: nav.refresh, replace: nav.replace, back: () => {} }),
  usePathname: () => "/contratos/relatorio", useSearchParams: () => new URLSearchParams(),
}));

let root: Root, caixa: HTMLDivElement;
afterEach(() => { act(() => root.unmount()); caixa.remove(); document.body.innerHTML = ""; nav.push.mockClear(); });
const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };

const item = {
  contratoId: "ct1", numero: "CT-18", cliente: "Hospital Fictício", clienteId: "c1", periodicidade: "MENSAL",
  valorMensal: 1200, statusMes: "PENDENTE", progresso: 0, dataAgendada: "2026-03-10T00:00:00.000Z", os: null, ultimaManutencao: null,
};

async function montar(deRelatorios?: boolean) {
  const { RelatorioContratosClient } = await import("@/components/contratos/relatorio-contratos-client");
  const { PermissoesProvider } = await import("@/components/providers/permissoes-provider");
  caixa = document.createElement("div");
  document.body.appendChild(caixa);
  root = createRoot(caixa);
  const tela = createElement(RelatorioContratosClient, { mes: 3, ano: 2026, itens: [item] as any, tecnicos: [], clientes: [], ...(deRelatorios === undefined ? {} : { deRelatorios }) });
  await act(async () => { root.render(createElement(PermissoesProvider, { role: "OPERADOR", permissoes: permissoesTotais(), children: tela })); });
}

describe("Relatório de manutenções: de onde veio", () => {
  it("vindo da página Relatórios, a seta volta para ela e o mês seguinte guarda a origem", async () => {
    await montar(true);
    const voltar = $("[data-voltar-manutencoes]")!;
    expect(voltar.getAttribute("href")).toBe("/financeiro/relatorios");
    expect(voltar.getAttribute("aria-label")).toBe("Voltar aos relatórios");
    // O navegador de mês: ‹ mês ano ›
    const botoes = [...($("select")!.closest("div")!.querySelectorAll(":scope > button"))];
    await clicar(botoes.at(-1)!);
    expect(nav.push).toHaveBeenLastCalledWith("/contratos/relatorio?mes=4&ano=2026&voltar=relatorios");
  });

  it("vindo do Contratos (sem a origem), a seta volta para os contratos e o mês não leva a origem", async () => {
    await montar();
    expect($("[data-voltar-manutencoes]")!.getAttribute("href")).toBe("/contratos");
    const botoes = [...($("select")!.closest("div")!.querySelectorAll(":scope > button"))];
    await clicar(botoes[0]);
    expect(nav.push).toHaveBeenLastCalledWith("/contratos/relatorio?mes=2&ano=2026");
  });
});
