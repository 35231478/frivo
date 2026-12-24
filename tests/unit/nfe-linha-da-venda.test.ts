import { describe, expect, it } from "vitest";
import { unitarioDaNota } from "@/lib/nfe/linha-da-venda";
import { totalDaConta } from "@/lib/arredondar";

describe("a linha da nota fecha no total da venda", () => {
  it.each([[2, 2189.9, 4379.8, 2189.9], [3, 33.33, 100, 33.3333], [7, 14.29, 100, 14.2857], [0, 10, 0, 10]])("%s × %s = %s", (q, u, t, esperado) => {
    const un = unitarioDaNota(q, u, t);
    expect(un).toBe(esperado);
    if (q) expect(totalDaConta(q, un)).toBe(t);
  });
  it("quando nem quatro decimais fecham, fica o unitário da venda", () => expect(unitarioDaNota(9999, 0.01, 100.55)).toBe(0.01));
});
