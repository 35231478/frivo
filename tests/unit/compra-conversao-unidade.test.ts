/** As contas da conversão de unidade de medida na compra, e a conversão na tela da nova compra (componentes) */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { comoComprou, fatorDigitadoVale, medidaNoHistorico, noEstoque, pedeConversao, precisaDeMedida, quantidadeCabe, valorNoEstoque, valorPelaConversao } from "@/lib/compras/item-medida";

const ROLO = { quantidade: 2, unidade: "rolo", fator: 15, valor: 100 };
const ler = (p: string) => readFileSync(path.resolve(__dirname, "../..", p), "utf8");

describe("conversão de unidade de medida na compra", () => {
  it("2 rolos de 15 m a R$ 100,00 são 30 m, e o total não perde centavo", () => {
    expect(noEstoque(ROLO)).toBe(30);
    expect(valorNoEstoque(ROLO)! * 30).toBeCloseTo(200, 10);
    expect(valorNoEstoque({ ...ROLO, quantidade: 1, unidade: "caixa", fator: 300, valor: 1000 })! * 300).toBeCloseTo(1000, 10);
  });
  it("só pede com produto e unidade diferente da do produto", () => {
    expect(pedeConversao("p1", "rolo", "m")).toBe(true);
    expect(pedeConversao("p1", " M ", "m")).toBe(false);
    expect(pedeConversao("", "rolo", "m")).toBe(false);
  });
  it("a mesma unidade com outro nome não pede; lata não é litro", () => {
    for (const [a, b] of [["pç", "un"], ["PC", "un"], ["peças", "un"], ["un", "pc"], ["unidade", "un"], ["metro", "m"], ["metros", "M"], ["m", "metro"], ["quilo", "kg"], ["rolo", "rl"], ["lata", "lt"], ["litro", "l"]])
      expect([a, b, pedeConversao("p1", a, b)]).toEqual([a, b, false]);
    for (const [a, b] of [["caixa", "un"], ["cm", "m"], ["g", "kg"], ["lt", "l"], ["litro", "lt"], ["pacote", "pc"], ["m2", "m"]]) expect([a, b, pedeConversao("p1", a, b)]).toEqual([a, b, true]);
  });
  it("até 3 casas, como o estoque", () => {
    expect([1, 1.5, 1.235, 0.001].every(quantidadeCabe)).toBe(true);
    expect(quantidadeCabe(1.2345)).toBe(false);
    expect(precisaDeMedida({ quantidade: 1.25, unidade: "kg", fator: 1, valor: 10 }, "kg")).toBe(false);
    expect(precisaDeMedida({ quantidade: 1.235, unidade: "kg", fator: 1, valor: 10 }, "kg")).toBe(true);
  });
  it("o valor que veio da última compra acompanha a conversão; o digitado fica", () => {
    expect(valorPelaConversao(6.5, 6.5, 1, 15)).toBe(97.5);
    expect(valorPelaConversao(99, 6.5, 1, 15)).toBe(99);
  });
  it("fator vazio, zero ou negativo não vale", () => {
    expect([null, 0, -1].map((f) => fatorDigitadoVale(f))).toEqual([false, false, false]);
    expect(fatorDigitadoVale(15)).toBe(true);
  });
  it("quem lê a compra vê como foi comprado", () => {
    expect(comoComprou({ quantidade: 30, unidade: "m", medida: ROLO })).toMatchObject({ quantidade: 2, unidade: "rolo" });
    expect(medidaNoHistorico({ quantidade: 30, unidade: "m", medida: ROLO })).toEqual({ quantidade: 2, unidade: "rolo (1 rolo = 15 m)" });
    expect(comoComprou({ quantidade: 3, unidade: "un" })).toMatchObject({ quantidade: 3, unidade: "un" });
  });
  it("o campo está na nova compra, no pedido e na repetição", () => {
    for (const f of ["form-compra", "editor-pedido", "editor-recorrencia"]) expect(ler(`components/compras/${f}.tsx`)).toContain("<ConversaoDoItem");
  });
});
