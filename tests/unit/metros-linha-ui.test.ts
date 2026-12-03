// @vitest-environment happy-dom
/**
 * ESTOQUE-CONTAGEM (parte 3) — o campo "Metros de linha" no painel de materiais do orçamento/OS, num DOM de verdade:
 * mudar os metros recalcula os itens que acompanham e soma o metro adicional; o item mudado à mão fica marcado, não é
 * sobrescrito, e "voltar ao padrão" desfaz. Dados fictícios (as contas em metros-linha.test).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

let root: Root | null = null; let caixa: HTMLDivElement | null = null;
afterEach(() => { if (root) act(() => root!.unmount()); root = null; document.body.innerHTML = ""; caixa = null; });
const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
const $$ = (s: string) => [...document.body.querySelectorAll(s)] as HTMLElement[];
const digitar = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => { (el as HTMLInputElement).focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
};
const sair = async (el: Element | null) => { await act(async () => { (el as HTMLInputElement).blur(); }); };
async function montar(e: React.ReactElement) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root!.render(e); });
}

const M = (id: string, produtoId: string, descricao: string, q: number, venda: number, extra: Record<string, unknown> = {}) =>
  ({ id, produtoId, descricao, unidade: "un", comportamento: "INCLUSO_NO_SERVICO" as const, quantidade: q, quantidadePadrao: q, valorVendaUnit: venda, custoUnit: null, origem: "KIT" as const, kitNome: "Linha split", ...extra });

describe("Metros de linha no painel de materiais", () => {
  it("5 m: barras 2 → 3 sem somar pela venda; serviço + 2 × R$ 150; alterado à mão fica; voltar ao padrão", async () => {
    const { MateriaisLinha } = await import("@/components/orcamento/materiais-linha");
    let atual: any;
    function Tela() {
      const [item, setItem] = useState<any>({ id: "l1", descricao: "Instalação", quantidade: 1, valorUnitario: 800, metrosLinha: 3, metrosPadrao: 3, valorMetroAdicional: 150, materiais: [
        M("m1", "isol", "Isolamento (barra 2 m)", 2, 30, { escalaComprimento: true, arredondaCima: true, quantidadePorMetro: 0.5, alteradoMao: false }),
        M("m2", "sup", "Suporte", 1, 60),
      ] });
      atual = item;
      return createElement(MateriaisLinha, { item, clienteId: null, catalogoProdutos: [], verCusto: false, onChange: (p: any) => setItem((i: any) => ({ ...i, ...p })) });
    }
    await montar(createElement(Tela));
    // Anotações 01/12: o painel nasce recolhido (só o resumo); o padrão dos metros fica no ⓘ
    expect($("[data-materiais-linha]")?.getAttribute("data-aberto")).toBe("false");
    expect($("[data-qtd-material]")).toBeNull();
    expect($("[data-metros-linha]")?.getAttribute("data-metros-padrao")).toBe("3");
    await act(async () => { ($("[data-abrir-materiais]") as HTMLButtonElement).click(); });
    expect($("[data-materiais-linha]")?.getAttribute("data-aberto")).toBe("true");

    await digitar($("[data-campo-metros]"), "5"); await sair($("[data-campo-metros]"));
    expect(atual.metrosLinha).toBe(5);
    expect(atual.materiais.map((m: any) => [m.quantidade, m.quantidadePadrao])).toEqual([[3, 3], [1, 1]]);
    expect($("[data-ajuste-metros]")?.getAttribute("data-ajuste-metros")).toBe("300");
    expect($("[data-total-linha]")?.getAttribute("data-total-linha")).toBe("1100");

    // À mão: 4 barras → "alterado à mão"; mudar para 6 m não sobrescreve (o padrão vai a 3)
    await digitar($$("[data-qtd-material]")[0], "4"); await sair($$("[data-qtd-material]")[0]);
    // Sem o selo "alterado à mão" (anotações 01/12): só o "voltar ao padrão" na linha mudada
    expect($("[data-alterado-mao]")).toBeNull();
    expect($$("[data-material]")[0].getAttribute("data-mudado")).toBe("true");
    expect($$("[data-material]")[0].querySelector("[data-voltar-padrao]")).toBeTruthy();
    expect($$("[data-material]")[1].querySelector("[data-voltar-padrao]")).toBeNull();
    await digitar($("[data-campo-metros]"), "6"); await sair($("[data-campo-metros]"));
    expect(atual.materiais[0]).toMatchObject({ quantidade: 4, quantidadePadrao: 3, alteradoMao: true });
    // 800 + (4 − 3) × 30 + 3 × 150 = 1.280
    expect($("[data-total-linha]")?.getAttribute("data-total-linha")).toBe("1280");
    await act(async () => { $("[data-voltar-padrao]")!.click(); });
    expect(atual.materiais[0]).toMatchObject({ quantidade: 3, alteradoMao: false });
    expect($("[data-voltar-padrao]")).toBeNull();
  });

  it("linha sem kit com comprimento: nenhum campo de metros (como sempre)", async () => {
    const { MateriaisLinha } = await import("@/components/orcamento/materiais-linha");
    await montar(createElement(MateriaisLinha, { item: { id: "l1", descricao: "Limpeza", quantidade: 1, valorUnitario: 150, materiais: [M("m1", "sup", "Suporte", 1, 60)] }, clienteId: null, catalogoProdutos: [], verCusto: false, onChange: () => {} }));
    expect($("[data-metros-linha]")).toBeNull();
    expect($("[data-ajuste-metros]")).toBeNull();
  });
});
