// @vitest-environment happy-dom
/** Valor colado de planilha: o número da primeira célula, no jeito brasileiro, em todo campo de valor. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { valorColado } from "@/lib/ui/valor-colado";
import { ColarValor } from "@/components/ui/colar-valor";
import { InputDinheiro } from "@/components/ui/input-dinheiro";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe("valorColado", () => {
  it.each([
    ["1234,56", "1234,56"], ["1.234,56", "1234,56"], ["1,234.56", "1234,56"], ["1234.56", "1234,56"], ["R$ 1.234,56", "1234,56"],
    ["R$\u00a01.234,56\t", "1234,56"], ["-1.234,56\r\n", "-1234,56"], ["100,00\n200,00", "100,00"], ["\t\t35,5\t9", "35,5"],
    ["1.234.567", "1234567"], ["1,234,567.89", "1234567,89"], ["1.234", "1.234"], ["2,5", "2,5"], ["10%", "10"],
  ])("%j → %j", (de, para) => expect(valorColado(de)).toBe(para));
  it.each(["", "abc", "12/03/2026", "NF 123", "1,2,3", "..", "1.2.3,4.5"])("%j não é número: segue o colar do navegador", (t) => expect(valorColado(t)).toBeNull());
});

describe("no campo", () => {
  let caixa: HTMLDivElement; let root: Root; let computador = true; let valor: number | null = null;
  function Tela() {
    const [v, setV] = useState<number | null>(null);
    valor = v;
    return createElement("div", null, createElement(ColarValor), createElement(InputDinheiro as any, { valor: v, onChange: setV, id: "v" }), createElement("input", { id: "texto" }));
  }
  beforeEach(async () => {
    computador = true;
    vi.stubGlobal("matchMedia", () => ({ matches: computador, addEventListener() {}, removeEventListener() {} }));
    caixa = document.createElement("div"); document.body.appendChild(caixa); root = createRoot(caixa);
    await act(async () => { root.render(createElement(Tela)); });
  });
  afterEach(() => { act(() => root.unmount()); document.body.innerHTML = ""; vi.unstubAllGlobals(); });
  const colar = async (id: string, texto: string) => {
    const el = document.getElementById(id) as HTMLInputElement;
    el.focus();
    const e = new Event("paste", { bubbles: true, cancelable: true });
    Object.assign(e, { clipboardData: { getData: () => texto } });
    await act(async () => { el.dispatchEvent(e); });
    return e.defaultPrevented;
  };
  it("a célula no formato americano entra certa", async () => {
    expect(await colar("v", "1,234.56\t2")).toBe(true);
    expect(valor).toBe(1234.56);
  });
  it("campo de texto e celular: nada muda", async () => {
    expect(await colar("texto", "1,234.56")).toBe(false);
    computador = false;
    expect(await colar("v", "1,234.56")).toBe(false);
  });
});
