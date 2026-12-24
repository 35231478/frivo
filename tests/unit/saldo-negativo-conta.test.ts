// @vitest-environment happy-dom
/**
 * Saldo da conta financeira negativo (cartão com fatura em aberto, conta no cheque especial): o menos digitado vale no
 * "Saldo final da conta no dia anterior" e no "Saldo de hoje no banco". Antes, "-250,00" era gravado como 250,00 a favor.
 * Nos outros campos de dinheiro o sinal continua fora.
 */
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { InputDinheiro } from "@/components/ui/input-dinheiro";
import { lerDinheiro, limparDigitacaoDinheiro, textoDinheiro } from "@/lib/ui/dinheiro";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

describe("saldo negativo: a leitura", () => {
  it("com sinal, o menos vale; sem sinal, continua inválido", () => {
    expect(lerDinheiro("-250,00", true)).toBe(-250);
    expect(lerDinheiro("−1.250,5", true)).toBe(-1250.5);
    expect(lerDinheiro("R$ -0,05", true)).toBe(-0.05);
    expect(lerDinheiro("250,00", true)).toBe(250);
    expect(Object.is(lerDinheiro("-0", true), 0)).toBe(true);
    expect(lerDinheiro("-", true)).toBeNull();
    expect(lerDinheiro("-250,00")).toBeNull();
    expect(textoDinheiro(-1250.5)).toBe("-1.250,50");
  });
  it("a digitação guarda só o menos do começo", () => {
    expect(limparDigitacaoDinheiro("-25-0,00", true)).toBe("-250,00");
    expect(limparDigitacaoDinheiro("250-", true)).toBe("250");
    expect(limparDigitacaoDinheiro("-250,00")).toBe("250,00");
  });
});

describe("saldo negativo: o campo", () => {
  let el: HTMLDivElement, root: Root, valores: (number | null)[];
  beforeEach(() => { el = document.body.appendChild(document.createElement("div")); root = createRoot(el); valores = []; });
  afterEach(() => { act(() => root.unmount()); el.remove(); });
  const digitar = (comSinal: boolean, t: string) => {
    act(() => root.render(createElement(InputDinheiro, { valor: null, comSinal, onChange: (v: number | null) => { valores.push(v); } })));
    const i = el.querySelector("input")!;
    act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(i, t); i.dispatchEvent(new Event("input", { bubbles: true })); });
    return i;
  };
  it("o saldo aceita -250,00 e abre o teclado que tem o menos", () => {
    const i = digitar(true, "-250,00");
    expect(valores.at(-1)).toBe(-250);
    expect(i.value).toBe("-250,00");
    expect(i.getAttribute("inputmode")).toBe("text");
  });
  it("os outros campos de dinheiro continuam sem sinal", () => {
    const i = digitar(false, "-250,00");
    expect(valores.at(-1)).toBe(250);
    expect(i.getAttribute("inputmode")).toBe("decimal");
  });
  it("os dois campos de saldo da conta usam o sinal", () => {
    for (const [f, campo] of [["components/cadastros/editores/editor-conta-financeira.tsx", "saldoInicial"], ["components/financeiro/acertar-saldo.tsx", "saldoHoje"]]) {
      const linha = readFileSync(f, "utf8").split("\n").find((l) => l.includes("<InputDinheiro") && l.includes(`data-campo="${campo}"`));
      expect(linha, f).toContain("comSinal");
    }
  });
});
