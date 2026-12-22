/**
 * Caçada FI2-3 — data que não existe no calendário é recusada (antes 31/11 virava 01/12 calado, e 32/12 dava erro 500):
 * transferência entre contas, pagar a fatura do cartão e o saldo inicial da conta (cadastro).
 */
import { describe, expect, it } from "vitest";
import { diaIsoExiste } from "@/lib/datas/dia-existe";
import { transferenciaSchema } from "@/lib/financeiro/transferencias";
import { pagarFaturaSchema } from "@/lib/financeiro/fatura-cartao";

describe("caçada FI2-3: dia que não existe", () => {
  it("o helper", () => {
    for (const v of ["2026-11-30", "2028-02-29", "2026-12-31"]) expect(diaIsoExiste(v)).toBe(true);
    for (const v of ["2026-11-31", "2026-02-29", "2026-02-30", "2026-12-32", "2026-13-01", "2026-00-10", "abc", "", null, 20261201]) expect(diaIsoExiste(v)).toBe(false);
  });

  it("transferência", () => {
    const base = { contaOrigemId: "a", contaDestinoId: "b", descricao: "Reserva", valor: 100 };
    expect(transferenciaSchema.safeParse({ ...base, data: "2026-11-30" }).success).toBe(true);
    expect(transferenciaSchema.safeParse({ ...base, data: "2026-11-31" }).success).toBe(false);
    expect(transferenciaSchema.safeParse({ ...base, data: "2026-12-32" }).success).toBe(false);
  });

  it("pagar a fatura do cartão", () => {
    const base = { mes: "2026-11", contaOrigemId: "a", valor: 100 };
    expect(pagarFaturaSchema.safeParse({ ...base, data: "2026-12-10" }).success).toBe(true);
    expect(pagarFaturaSchema.safeParse({ ...base, data: "2026-02-30" }).success).toBe(false);
  });
});
