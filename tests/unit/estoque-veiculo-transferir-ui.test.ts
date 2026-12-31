// @vitest-environment happy-dom
/**
 * Transferir a partir de Estoque › Veículos: abre Nova movimentação como transferência do local padrão para o veículo,
 * já nos produtos (vários de uma vez, e também para outro veículo). "Inverter" troca o sentido.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { hrefTransferirParaVeiculo } from "@/lib/estoque/movimentacao-manual";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {}, prefetch: () => {} }),
  usePathname: () => "/estoque/veiculos", useSearchParams: () => new URLSearchParams(),
}));

let root: Root; let caixa: HTMLDivElement;
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T | null;
const clicar = async (el: Element | null) => { expect(el).toBeTruthy(); await act(async () => { (el as HTMLElement).click(); }); };

beforeAll(async () => { await import("@/components/estoque/form-movimentacao"); }, 120_000);
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } })));
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
});
afterEach(async () => { await act(async () => root.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); });

describe("Ações do veículo, na lista", () => {
  const itens = async (p: { podeTransferir: boolean; podeInventario: boolean }) => {
    const { AcoesVeiculoEstoque } = await import("@/components/estoque/acoes-veiculo");
    await act(async () => { root.render(createElement(AcoesVeiculoEstoque, { id: "v1", rotulo: "TST1A01", comBotao: true, ...p })); });
    await clicar($("[data-acoes-veiculo=v1]"));
    return [...document.querySelectorAll("[role=menuitem]")].map((a) => [a.textContent?.trim(), a.getAttribute("href")]);
  };
  it("ver, transferir e inventariar; quem só vê tem só o estoque do veículo", async () => {
    expect(await itens({ podeTransferir: true, podeInventario: true })).toEqual([
      ["Ver estoque do veículo", "/estoque/veiculos?veiculo=v1"], ["Transferir", "/estoque/movimentacoes/nova?tipo=TRANSFERENCIA&para=v1"], ["Novo inventário", "/estoque/contagens/nova?veiculo=v1"],
    ]);
  });
  it("sem permissão de gerenciar", async () => {
    expect(await itens({ podeTransferir: false, podeInventario: false })).toEqual([["Ver estoque do veículo", "/estoque/veiculos?veiculo=v1"]]);
  });
});

describe("Nova movimentação vinda do veículo", () => {
  const LOCAIS = [
    { id: "dep", nome: "Depósito", tipo: "LOCAL", principal: true, padrao: true, ativo: true },
    { id: "v1", nome: "TST1A01 · Fiorino", tipo: "VEICULO", principal: false, padrao: false, ativo: true },
  ];
  const abrir = async (p: object) => {
    const { FormMovimentacao } = await import("@/components/estoque/form-movimentacao");
    await act(async () => { root.render(createElement(FormMovimentacao, { locais: LOCAIS, veCusto: false, ...p } as any)); });
  };
  it("o link leva o tipo e o veículo", () => {
    expect(hrefTransferirParaVeiculo("a b")).toBe("/estoque/movimentacoes/nova?tipo=TRANSFERENCIA&para=a%20b");
  });
  it("abre direto nos produtos, do local padrão para o veículo; Inverter troca o sentido", async () => {
    await abrir({ tipoInicial: "TRANSFERENCIA", paraInicial: "v1" });
    expect($("[data-etapa-produtos]")).toBeTruthy();
    expect($("[data-resumo-dados]")!.textContent).toContain("Depósito → TST1A01 · Fiorino");
    await clicar($("[data-inverter-transferencia]"));
    expect($("[data-resumo-dados]")!.textContent).toContain("TST1A01 · Fiorino → Depósito");
  });
  it("sem o veículo no link, começa nos dados; fora da transferência não há o que inverter", async () => {
    await abrir({ tipoInicial: "TRANSFERENCIA" });
    expect($("[data-etapa-dados]")).toBeTruthy();
    await act(async () => root.unmount()); root = createRoot(caixa);
    await abrir({ tipoInicial: "SAIDA", paraInicial: "v1" });
    expect($("[data-etapa-dados]")).toBeTruthy();
    expect($("[data-inverter-transferencia]")).toBeNull();
  });
});
