import { describe, expect, it } from "vitest";
import { formatarMoeda } from "@/lib/utils";
import { valorSemMoeda } from "@/lib/orcamentos/proposta";

// Varredura 16/12: o total "Transferências (saída)" do Fluxo de caixa mostrava "-R$ 0,00" (zero negado).
const semEspacoDuro = (t: string) => t.replace(/ /g, " ");

describe("formatarMoeda e valorSemMoeda não mostram zero negativo", () => {
  it("-0 e restos abaixo de meio centavo saem como zero", () => {
    expect(semEspacoDuro(formatarMoeda(-0))).toBe("R$ 0,00");
    expect(semEspacoDuro(formatarMoeda(-0.004))).toBe("R$ 0,00");
    expect(semEspacoDuro(formatarMoeda(0.001))).toBe("R$ 0,00");
    expect(valorSemMoeda(-0)).toBe("0,00");
    expect(valorSemMoeda(-0.001)).toBe("0,00");
  });

  it("valores de verdade mantêm o sinal e o arredondamento", () => {
    expect(semEspacoDuro(formatarMoeda(-20200))).toBe("-R$ 20.200,00");
    expect(semEspacoDuro(formatarMoeda(-0.01))).toBe("-R$ 0,01");
    expect(semEspacoDuro(formatarMoeda(1234.5))).toBe("R$ 1.234,50");
    expect(formatarMoeda(null)).toBe("—");
    expect(valorSemMoeda(-12.5)).toBe("-12,50");
  });
});
