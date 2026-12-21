import { describe, expect, it } from "vitest";
import { contaReceberUpdateSchema, pagamentoContaPagarSchema, temCentavo } from "@/lib/validations";

/** VF-30: o banco guarda duas casas; um valor abaixo de um centavo não pode virar conta ou baixa de R$ 0,00 */
describe("VF-30: valor abaixo de um centavo", () => {
  it("temCentavo arredonda como o banco", () => {
    expect(temCentavo(0.004)).toBe(false);
    expect(temCentavo(0.005)).toBe(true);
    expect(temCentavo(0.01)).toBe(true);
    expect(temCentavo(1000)).toBe(true);
    expect(temCentavo(Number.NaN)).toBe(false);
  });

  it("o pagamento do pagar recusa 0,004 e aceita 0,01", () => {
    const base = { dataPagamento: "2026-12-21" };
    expect(pagamentoContaPagarSchema.safeParse({ ...base, valor: 0.004 }).success).toBe(false);
    expect(pagamentoContaPagarSchema.safeParse({ ...base, valor: 0.01 }).success).toBe(true);
  });

  it("editar o valor do receber recusa 0,004", () => {
    expect(contaReceberUpdateSchema.safeParse({ valor: 0.004 }).success).toBe(false);
    expect(contaReceberUpdateSchema.safeParse({ valor: 12.34 }).success).toBe(true);
  });
});
