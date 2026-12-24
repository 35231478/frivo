// @vitest-environment happy-dom
/** D-35: "Marcar como garantia" com orçamento aprovado abre a pergunta; só marca depois da escolha. Dados fictícios. */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.setConfig({ testTimeout: 30_000 });
const nav = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: nav.refresh }), usePathname: () => "/ordens/os1", useSearchParams: () => new URLSearchParams() }));

let root: Root, caixa: HTMLDivElement, orcamentos: any[];
const corpos: any[] = [];
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const clicar = (s: string) => act(async () => { $<HTMLElement>(s)!.click(); await new Promise((r) => setTimeout(r, 0)); });
const GARANTIA = {
  emGarantia: false, equipamentos: [], custo: null, motivoNaoMarcar: null, podeCortesia: false, cortesiaMotivo: null, orcamentosACobrar: [],
  servico: { osId: "os0", rotulo: "OS-100", fim: "2099-01-10T00:00:00.000Z", situacao: "vigente", tecnicos: [], pecas: [], equipamento: null, porLocal: false },
};
const montar = async (garantia: object = {}) => {
  const { LinhaGarantiaOs } = await import("@/components/os/ficha/garantia-os");
  caixa = document.body.appendChild(document.createElement("div"));
  root = createRoot(caixa);
  await act(async () => { root.render(createElement(LinhaGarantiaOs, { osId: "os1", garantia: { ...GARANTIA, ...garantia } as any, abertaEm: "2026-12-01", podeEditar: true })); });
};

beforeAll(async () => { await import("@/components/os/ficha/garantia-os"); }, 120_000);
beforeEach(() => {
  corpos.length = 0; nav.refresh.mockClear();
  orcamentos = [{ id: "o1", codigo: "ORC-1", valor: 1200, motivoNaoCancelar: null, avisos: ["O cliente já aprovou este orçamento."] }];
  vi.stubGlobal("fetch", vi.fn(async (_u: string, init: RequestInit) => {
    const corpo = JSON.parse(String(init.body)); corpos.push(corpo);
    return corpo.orcamento ? new Response("{}", { status: 200 }) : new Response(JSON.stringify({ erro: "x", orcamentos }), { status: 409 });
  }));
});
afterEach(() => { act(() => root.unmount()); caixa.remove(); vi.unstubAllGlobals(); });

describe("garantia com orçamento aprovado", () => {
  it("pergunta, sem opção marcada; a escolha vai no pedido", async () => {
    await montar();
    await clicar('[data-marcar-garantia="linha"]');
    expect($("[data-pergunta-orcamento]")!.textContent).toMatch(/O orçamento ORC-1 \(R\$\s1\.200,00\) está aprovado e ainda não foi faturado\./);
    expect($<HTMLButtonElement>("[data-confirmar-garantia]")!.disabled).toBe(true);
    await clicar('[data-escolha-orcamento="CANCELAR"]');
    await clicar("[data-confirmar-garantia]");
    expect(corpos).toEqual([{ emGarantia: true }, { emGarantia: true, orcamento: "CANCELAR" }]);
    expect($("[data-pergunta-orcamento]")).toBeNull();
    expect(nav.refresh).toHaveBeenCalledTimes(1);
  });

  it("sem poder cancelar, a opção fica travada com o motivo; na OS de garantia, o topo lembra o orçamento", async () => {
    orcamentos = [{ id: "o1", codigo: "ORC-1", valor: null, motivoNaoCancelar: "Seu perfil não cancela orçamentos.", avisos: [] }];
    await montar();
    await clicar('[data-marcar-garantia="linha"]');
    expect($<HTMLInputElement>('[data-escolha-orcamento="CANCELAR"]')!.disabled).toBe(true);
    expect($("[data-pergunta-orcamento]")!.textContent).toContain("Seu perfil não cancela orçamentos.");
    act(() => root.unmount()); caixa.remove();
    await montar({ emGarantia: true, orcamentosACobrar: [{ id: "o1", codigo: "ORC-1", valor: 1200 }] });
    expect($("[data-garantia-orcamento]")!.textContent).toMatch(/O orçamento ORC-1 \(R\$\s1\.200,00\) continua para faturar\./);
    expect($("[data-garantia-orcamento] a")!.getAttribute("href")).toBe("/orcamentos/o1?aba=cobranca");
  });
});
