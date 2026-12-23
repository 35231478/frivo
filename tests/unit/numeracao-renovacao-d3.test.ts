/**
 * D3 (decisão do Edione, 21/12: "conforme o Conta Azul"): na renovação, a numeração das parcelas segue a do contrato. No
 * CA cada venda mostra "Contrato X de Y" (Y = total de repetições); renovar 24 por mais 12 faz as novas seguirem como
 * 25 de 36. No Frivo a parcela é DERIVADA (lib/contratos/parcela): conta do início, total pela vigência. Aqui fica preso.
 */
import { describe, expect, it } from "vitest";
import { parcelaDoContrato } from "@/lib/contratos/parcela";
import { maisMeses, mesesAteOFimNovo, numeracaoNaRenovacao, parcelasDaVigencia, textoNumeracaoNaRenovacao } from "@/lib/contratos/renovacao";

const CT = { dataInicio: "2026-12-01", dataFim: "2028-11-30", periodicidade: "MENSAL" };

describe("D3: numeração das parcelas na renovação", () => {
  it("antes: 24 parcelas (dez/2026 a nov/2028); a de nov/2028 é a 24/24 e dez/2028 não existe", () => {
    expect(parcelasDaVigencia(CT.dataInicio, CT.dataFim, CT.periodicidade)).toBe(24);
    expect(parcelaDoContrato(CT, 2026, 12)).toEqual({ numero: 1, total: 24 });
    expect(parcelaDoContrato(CT, 2028, 11)).toEqual({ numero: 24, total: 24 });
    expect(parcelaDoContrato(CT, 2028, 12)).toBeNull();
  });

  it("renovado por mais 12: as novas continuam (25/36 a 36/36) e as de antes mostram o total novo, sem renumerar", () => {
    const renovado = { ...CT, dataFim: maisMeses(CT.dataFim, 12) };
    expect(renovado.dataFim).toBe("2029-11-30");
    expect(parcelaDoContrato(renovado, 2028, 12)).toEqual({ numero: 25, total: 36 });
    expect(parcelaDoContrato(renovado, 2029, 11)).toEqual({ numero: 36, total: 36 });
    expect(parcelaDoContrato(renovado, 2027, 1)).toEqual({ numero: 2, total: 36 });
    expect(numeracaoNaRenovacao({ inicio: CT.dataInicio, fimAtual: CT.dataFim, fimNovo: renovado.dataFim, periodicidade: "MENSAL" }))
      .toEqual({ antes: 24, depois: 36, primeiraNova: 25 });
    expect(textoNumeracaoNaRenovacao({ antes: 24, depois: 36, primeiraNova: 25 }, renovado.dataFim))
      .toBe("Hoje: parcelas 1 a 24. Renovado até 30/11/2029: 1 a 36, e as novas seguem de 25/36 a 36/36.");
    expect(textoNumeracaoNaRenovacao({ antes: 24, depois: 25, primeiraNova: 25 }, "2028-12-30")).toContain("e a nova é a 25/25.");
  });

  it("por mais N meses: o N que leva do fim atual ao fim novo (1 a 120); data avulsa ou para trás = null", () => {
    expect(mesesAteOFimNovo("2028-11-30", "2029-11-30")).toBe(12);
    expect(mesesAteOFimNovo("2027-01-31", "2027-02-28")).toBe(1);
    expect(mesesAteOFimNovo("2027-02-28", "2027-03-31")).toBe(1);
    expect(mesesAteOFimNovo("2027-02-28", "2028-02-29")).toBe(12);
    expect(mesesAteOFimNovo("2028-11-30", "2029-11-15")).toBeNull();
    expect(mesesAteOFimNovo("2028-11-30", "2028-10-31")).toBeNull();
    expect(mesesAteOFimNovo("2028-11-30", maisMeses("2028-11-30", 121))).toBeNull();
    expect(numeracaoNaRenovacao({ inicio: CT.dataInicio, fimAtual: CT.dataFim, fimNovo: "2028-10-31" })).toBeNull();
  });
});
