// @vitest-environment happy-dom
/** O filtro de local do portal: lista simples até 8 locais; com mais, a lista com busca (a rede com 40 unidades) */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { LOCAIS_SEM_BUSCA, SeletorDeLocal } from "@/components/portal/seletor-de-local";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let raiz: Root; let caixa: HTMLDivElement;
beforeEach(() => { caixa = document.createElement("div"); document.body.appendChild(caixa); raiz = createRoot(caixa); });
afterEach(() => { act(() => raiz.unmount()); caixa.remove(); });
const locais = (n: number) => Array.from({ length: n }, (_, i) => ({ value: `u${i + 1}`, label: i === 3 ? "Unidade Alto da Glória" : `Unidade ${i + 1}` }));
const montar = (n: number, valor = "", onChange = vi.fn()) => { act(() => raiz.render(createElement(SeletorDeLocal, { locais: locais(n), valor, onChange }))); return onChange; };

describe("SeletorDeLocal", () => {
  it("poucos locais: a lista simples de sempre", () => {
    montar(LOCAIS_SEM_BUSCA);
    expect(caixa.querySelector("select")!.getAttribute("aria-label")).toBe("Local");
    expect(caixa.querySelectorAll("option")).toHaveLength(LOCAIS_SEM_BUSCA + 1);
  });

  it("muitos locais: digitar acha sem acento, o toque escolhe e o × volta a todos", () => {
    const mudou = montar(40);
    const botao = () => caixa.querySelector<HTMLElement>("[data-local-com-busca] [role=combobox]")!;
    expect(caixa.querySelector("select")).toBeNull();
    expect(botao().textContent).toBe("Todos os locais");
    act(() => botao().click());
    const campo = caixa.querySelector<HTMLInputElement>("[data-campo-busca]")!;
    act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(campo, "gloria"); campo.dispatchEvent(new Event("input", { bubbles: true })); });
    const opcoes = caixa.querySelectorAll<HTMLElement>("[role=option]");
    expect([...opcoes].map((o) => o.textContent)).toEqual(["Unidade Alto da Glória"]);
    act(() => opcoes[0].click());
    expect(mudou).toHaveBeenLastCalledWith("u4");
    montar(40, "u4", mudou);
    expect(botao().textContent).toContain("Unidade Alto da Glória");
    act(() => caixa.querySelector<HTMLElement>("[data-limpar-busca]")!.click());
    expect(mudou).toHaveBeenLastCalledWith("");
  });
});
