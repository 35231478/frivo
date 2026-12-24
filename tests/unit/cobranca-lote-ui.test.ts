// @vitest-environment happy-dom
/** A janela "Configurar cobrança": prévia antes de gravar, só os que mudam vão no Gravar, e a falha fica com o motivo. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
const nega = vi.hoisted(() => new Set<string>());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/providers/permissoes-provider", () => ({ usePermissoes: () => ({ pode: (m: string, a: string) => !nega.has(`${m}.${a}`) }) }));

let caixa: HTMLDivElement, root: Root, pedidos: any[], gravou: any;
const fechar = vi.fn();
const linha = (id: string, x = {}) => ({ id, numero: id.toUpperCase(), cliente: "Cliente Fictício", mudancas: ["Geração: dia 1"], avisos: [], motivo: null, ...x });
beforeEach(async () => {
  nega.clear(); fechar.mockClear(); pedidos = [];
  gravou = [linha("ct1"), linha("ct2")];
  globalThis.fetch = vi.fn(async (_u: string, o?: RequestInit) => {
    if (!o?.method) return Response.json({ servicos: [{ id: "s1", nome: "Manutenção preventiva" }], contas: [{ id: "b1", nome: "Banco Sul" }] });
    const c = JSON.parse(String(o.body)); pedidos.push(c);
    return Response.json({ linhas: c.simular ? [linha("ct1"), linha("ct2", { avisos: ["A cobrança já sai vencida: o vencimento cai antes do dia da geração."] }), linha("ct3", { mudancas: [], motivo: "Só o contrato suspenso: o ativo se edita na ficha dele" })] : gravou });
  }) as any;
  caixa = document.body.appendChild(document.createElement("div")); root = createRoot(caixa);
  const { JanelaConfigurarCobranca } = await import("@/components/contratos/configurar-cobranca");
  await act(async () => { root.render(createElement(JanelaConfigurarCobranca, { ids: ["ct1", "ct2", "ct3"], onFechar: fechar })); });
});
afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; });

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const clicar = (s: string) => act(async () => { $(s).click(); await new Promise((r) => setTimeout(r, 0)); });
const escolher = (s: string, v: string) => act(async () => { const e = $<HTMLSelectElement>(s); e.value = v; e.dispatchEvent(new Event("change", { bubbles: true })); });
const chaves = () => [...document.querySelectorAll<HTMLButtonElement>("[data-cobranca-automacao] [role=switch]")];

describe("JanelaConfigurarCobranca", () => {
  it("sem nada escolhido não há prévia; a prévia separa quem muda de quem fica; Salvar leva só os que mudam", async () => {
    expect($<HTMLButtonElement>("[data-previa-da-cobranca]").disabled).toBe(true);
    await escolher("[data-cobranca-dia]", "1");
    await escolher("[data-cobranca-servico]", "s1");
    expect(chaves()).toHaveLength(1);
    await act(async () => { chaves()[0].click(); });
    expect(chaves()).toHaveLength(4);
    await act(async () => { chaves()[2].click(); });
    await clicar("[data-previa-da-cobranca]");
    expect(pedidos[0]).toMatchObject({ ids: ["ct1", "ct2", "ct3"], simular: true, diaFaturamento: 1, servicoId: "s1", faturamentoAutomatico: true, emitirNfseAuto: true });
    // Quem tem aviso vem primeiro
    expect([...document.querySelectorAll<HTMLElement>("[data-cobranca]")].map((x) => x.dataset.cobranca)).toEqual(["ct2", "ct1"]);
    expect($("[data-fora-cobranca]").textContent).toContain("1 contrato fica como está");
    expect($("[data-gravar-cobranca]").textContent).toContain("Salvar em 2 contratos");
    await clicar("[data-gravar-cobranca]");
    expect(pedidos[1]).toMatchObject({ ids: ["ct1", "ct2"], simular: false, diaFaturamento: 1 });
    expect(fechar).toHaveBeenCalledWith(true);
  });
  it("o que não gravou fica na janela com o motivo", async () => {
    gravou = [linha("ct1"), linha("ct2", { motivo: "Não foi possível salvar. Tente de novo." })];
    await escolher("[data-cobranca-forma]", "BOLETO");
    await clicar("[data-previa-da-cobranca]"); await clicar("[data-gravar-cobranca]");
    expect($("[data-falhas-cobranca]").textContent).toBe("CT2 Não foi possível salvar. Tente de novo.");
    expect(fechar).not.toHaveBeenCalled();
  });
  it("sem Medições o envio automático fica travado", async () => {
    act(() => root.unmount()); nega.add("financeiro.medicoes"); root = createRoot(caixa);
    const { JanelaConfigurarCobranca } = await import("@/components/contratos/configurar-cobranca");
    await act(async () => { root.render(createElement(JanelaConfigurarCobranca, { ids: ["ct1"], onFechar: fechar })); });
    expect(chaves()[0].disabled).toBe(true);
  });
});
