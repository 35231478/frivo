/** As regras da chave Pago (Nova despesa) e Recebido (Nova receita): docs/financeiro/cliques-conta-azul.csv, tarefa 1 */
import { describe, expect, it } from "vitest";
import { diaDaBaixa, motivoBaixaAoLancar } from "@/lib/financeiro/baixa-ao-lancar";

const ok = { dia: "2026-12-10", contaBancariaId: "cb1", parcelado: false, repetindo: false };

describe("baixa ao lançar", () => {
  it("a data sugerida é a do vencimento, ou hoje quando ele ainda não chegou", () => {
    expect(diaDaBaixa("2026-12-05", "2026-12-10")).toBe("2026-12-05");
    expect(diaDaBaixa("2026-12-20", "2026-12-10")).toBe("2026-12-10");
    expect(diaDaBaixa(null, "2026-12-10")).toBe("2026-12-10");
  });
  it("as recusas, cada uma no campo certo", () => {
    expect(motivoBaixaAoLancar("pagar", ok, "2026-12-10")).toBeNull();
    expect(motivoBaixaAoLancar("pagar", { ...ok, dia: "2026-12-11" }, "2026-12-10")?.campo).toBe("baixaEm");
    expect(motivoBaixaAoLancar("receber", { ...ok, dia: "" }, "2026-12-10")?.erro).toBe("Informe a data do recebimento.");
    expect(motivoBaixaAoLancar("pagar", { ...ok, contaBancariaId: "" }, "2026-12-10")).toEqual({ campo: "contaBancariaId", erro: "Informe a conta de pagamento." });
    expect(motivoBaixaAoLancar("pagar", { ...ok, parcelado: true }, "2026-12-10")?.campo).toBe("baixaEm");
    expect(motivoBaixaAoLancar("receber", { ...ok, repetindo: true }, "2026-12-10")?.campo).toBe("baixaEm");
  });
});
