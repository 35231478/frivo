/** O valor do estoque pelo custo médio: separar para a OS (disponível vira reservado) não muda o valor nem em um centavo */
import { describe, expect, it } from "vitest";
import { valorEmEstoque } from "@/lib/estoque/regras";

describe("valor em estoque", () => {
  it("69,998 kg a R$ 62,50 dá R$ 4.374,88, inteiro no disponível ou com 1,35 kg reservado", () => {
    expect(valorEmEstoque(69.998, 0, 62.5)).toBe(4374.88);
    expect(valorEmEstoque(68.648, 1.35, 62.5)).toBe(4374.88);
  });
  it("em qualquer divisão entre disponível e reservado o valor é o mesmo", () => {
    for (let mil = 1; mil < 70_000; mil += 137) expect(valorEmEstoque((69_998 - mil) / 1000, mil / 1000, 62.5)).toBe(4374.88);
  });
  it("sem custo não há valor; saldo negativo vale zero", () => {
    expect(valorEmEstoque(3, 0, null)).toBeNull();
    expect(valorEmEstoque(-3, 1, 10)).toBe(0);
  });
});
