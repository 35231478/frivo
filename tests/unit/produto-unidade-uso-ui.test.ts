// @vitest-environment happy-dom
/**
 * ESTOQUE-CONTAGEM (parte 2) — a unidade de uso nas telas, num DOM de verdade: nos materiais do orçamento/OS digita-se
 * em metro e grava em kg (mostrando os dois); no kit e na composição, o campo de quantidade faz a mesma conta. Fictício.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }));

let root: Root; let caixa: HTMLDivElement;
afterEach(() => { if (root) act(() => root.unmount()); caixa?.remove(); document.body.innerHTML = ""; });
const $ = <T extends Element = HTMLElement>(s: string) => document.body.querySelector(s) as T | null;
const texto = (el: Element | null) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const digitar = async (el: Element | null, valor: string) => {
  expect(el).toBeTruthy();
  await act(async () => { (el as HTMLInputElement).focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, valor); el!.dispatchEvent(new Event("input", { bubbles: true })); });
};
async function montar(e: React.ReactElement) {
  caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
  await act(async () => { root.render(e); });
}

const TUBO = { id: "tubo", nome: "Tubo de cobre 1/4", unidade: "kg", unidadeUso: "m", fatorUso: 0.123 };

describe("unidade de uso nas telas", () => {
  it("materiais do orçamento: padrão e quantidade em metro; digitar 5 m grava 0,615 kg", async () => {
    const { MateriaisLinha } = await import("@/components/orcamento/materiais-linha");
    const mudancas: any[] = [];
    function Tela() {
      const [item, setItem] = useState({ id: "l1", descricao: "Instalação", quantidade: 1, valorUnitario: 500, materiais: [
        { id: "m1", produtoId: "tubo", descricao: "Tubo de cobre 1/4", unidade: "kg", comportamento: "INCLUSO_NO_SERVICO" as const, quantidade: 0.369, quantidadePadrao: 0.369, valorVendaUnit: 100, custoUnit: null, origem: "KIT" as const, kitNome: "Linha" },
      ] });
      return createElement(MateriaisLinha, { item, clienteId: null, catalogoProdutos: [TUBO], verCusto: false, onChange: (p: any) => { mudancas.push(p); setItem((i) => ({ ...i, ...p })); } });
    }
    await montar(createElement(Tela));
    await act(async () => { ($("[data-abrir-materiais]") as HTMLButtonElement).click(); });
    // Anotações 01/12: o padrão saiu da coluna e foi para o ⓘ da quantidade (o mesmo texto)
    expect($("[data-qtd-padrao]")?.getAttribute("data-texto-padrao")).toBe("3 m · 0,369 kg");
    expect(($("[data-qtd-material]") as HTMLInputElement).value).toBe("3");
    await digitar($("[data-qtd-material]"), "5");
    expect(mudancas.at(-1).materiais[0].quantidade).toBe(0.615);
    expect($("[data-qtd-estoque]")?.getAttribute("data-qtd-estoque")).toBe("0.615");
    // (5 − 3) m = 0,246 kg × R$ 100,00/kg = + R$ 24,60 no serviço: a venda segue por kg (unidade de estoque)
    expect($("[data-ajuste]")?.getAttribute("data-ajuste")).toBe("24.6");
  });

  it("kit e composição: o campo em metro manda a quantidade em kg; sem unidade de uso, o campo de sempre", async () => {
    const { QuantidadeUso } = await import("@/components/estoque/quantidade-uso");
    let valor = "0.369";
    await montar(createElement(QuantidadeUso, { produto: TUBO, valor, onValor: (v: string) => { valor = v; }, "data-q": "1" } as any));
    expect(($("[data-q]") as HTMLInputElement).value).toBe("3");
    await digitar($("[data-q]"), "2,5");
    expect(valor).toBe("0.308"); // 2,5 × 0,123 = 0,3075 → 3 casas
    expect(texto($("[data-em-estoque]"))).toBe("0,308 kg");
    act(() => root.unmount()); caixa.remove();
    let simples = "2";
    await montar(createElement(QuantidadeUso, { produto: { unidade: "un" }, valor: simples, onValor: (v: string) => { simples = v; }, "data-q": "1" } as any));
    await digitar($("[data-q]"), "4");
    expect(simples).toBe("4");
    expect($("[data-em-estoque]")).toBeNull();
  });
});
