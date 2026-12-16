/** Nova despesa (P1): as regras puras do parcelado do contas a pagar (lib/financeiro/nova-despesa.ts) */
import { describe, expect, it } from "vitest";
import { MSG_BOLETO_NO_PARCELADO, ehParcelado, motivoNaoParcelarDespesa, parcelasDaDespesa } from "@/lib/financeiro/nova-despesa";
import { dividirEmParcelas, resumoDoLancamento } from "@/lib/financeiro/parcelas";

describe("parcelado da despesa", () => {
  it("só vale com 2 parcelas ou mais", () => {
    expect([ehParcelado(undefined), ehParcelado([]), ehParcelado([1]), ehParcelado([1, 2])]).toEqual([false, false, false, true]);
  });

  it("cada parcela: número '/i', número e total, valor e vencimento do plano, fechando em centavos", () => {
    const plano = dividirEmParcelas(1000, 3, "2027-01-31");
    const ps = parcelasDaDespesa("CP-2026-0042", plano);
    expect(ps.map((p) => [p.numero, p.parcelaNumero, p.parcelaTotal, p.valorTotal, p.dataVencimento.toISOString().slice(0, 10)])).toEqual([
      ["CP-2026-0042/1", 1, 3, 333.34, "2027-01-31"],
      ["CP-2026-0042/2", 2, 3, 333.33, "2027-02-28"],
      ["CP-2026-0042/3", 3, 3, 333.33, "2027-03-31"],
    ]);
    expect(resumoDoLancamento({ descricao: "Reforma", ...ps[1] })).toBe("2/3 - Reforma");
  });

  it("recusa o plano inválido e o boleto colado (o boleto entra em cada parcela, depois)", () => {
    const plano = dividirEmParcelas(1000, 2, "2027-01-10");
    expect(motivoNaoParcelarDespesa(1000, plano)).toBeNull();
    expect(motivoNaoParcelarDespesa(999, plano)).toMatch(/soma das parcelas/);
    expect(motivoNaoParcelarDespesa(1000, plano, "2379 3381")).toBe(MSG_BOLETO_NO_PARCELADO);
    expect(motivoNaoParcelarDespesa(1000, plano, "   ")).toBeNull();
  });
});
