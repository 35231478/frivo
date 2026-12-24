/** D-64 — um percentual para todos os itens da medição: a regra pura. Dados fictícios. */
import { describe, expect, it } from "vitest";
import { percentualEmTodos, percentualValido, quantidadeNoSaldo, textoPercentualEmTodos } from "@/lib/projetos/medicao-percentual";

const item = (id: string, quantidadeContratada: number, limite = quantidadeContratada) => ({ id, quantidadeContratada, limite });

describe("o mesmo % em todos os itens", () => {
  it("é do contratado e para no saldo de cada item", () => {
    expect(percentualEmTodos([item("a", 24), item("b", 360, 100), item("c", 2, 0)], 40)).toEqual({ quantidades: { a: 9.6, b: 100, c: 0 }, noSaldo: 2 });
    expect(percentualEmTodos([item("a", 24, 14.4)], 60)).toEqual({ quantidades: { a: 14.4 }, noSaldo: 0 });
    expect(percentualEmTodos([item("a", 24)], 0)).toEqual({ quantidades: { a: 0 }, noSaldo: 0 });
  });
  it("o % que é o saldo arredondado vale o saldo inteiro", () => {
    expect(quantidadeNoSaldo(66.67, item("a", 3, 2))).toBe(2);
    expect(quantidadeNoSaldo(33.33, item("a", 3, 1))).toBe(1);
    expect(quantidadeNoSaldo(50, item("a", 3, 2))).toBe(1.5);
  });
  it("de 0 a 100, e a frase do resultado", () => {
    expect([0, 100, 40.5, -1, 101, null].map((p) => percentualValido(p))).toEqual([true, true, true, false, false, false]);
    expect(textoPercentualEmTodos("40", 18, 0)).toBe("40% em 18 itens.");
    expect(textoPercentualEmTodos("40", 1, 1)).toBe("40% em 1 item. 1 parou no saldo do item.");
  });
});
