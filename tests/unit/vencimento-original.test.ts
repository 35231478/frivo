/**
 * Vencimento original (decisão 1 do Edione, 12/12; igual ao Conta Azul): o vencimento de antes da PRIMEIRA troca.
 * A regra pura que o Editar (receber e pagar), o lote, o boleto e o "esta e as próximas" espalham no update.
 */
import { describe, expect, it } from "vitest";
import { vencimentoOriginalAoTrocar, vencimentoOriginalDa } from "@/lib/financeiro/vencimento-original";

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
const chave = (o: { vencimentoOriginal?: Date }) => o.vencimentoOriginal?.toISOString().slice(0, 10) ?? null;

describe("vencimentoOriginalAoTrocar", () => {
  it("a primeira troca grava o vencimento de antes", () => {
    expect(chave(vencimentoOriginalAoTrocar({ dataVencimento: d("2026-12-10"), vencimentoOriginal: null }, d("2026-12-20")))).toBe("2026-12-10");
  });

  it("as trocas seguintes não mexem no original", () => {
    expect(vencimentoOriginalAoTrocar({ dataVencimento: d("2026-12-20"), vencimentoOriginal: d("2026-12-10") }, d("2026-12-30"))).toEqual({});
  });

  it("sem troca de dia, sem vencimento mexido ou sem vencimento antes: nada", () => {
    expect(vencimentoOriginalAoTrocar({ dataVencimento: d("2026-12-10"), vencimentoOriginal: null }, d("2026-12-10"))).toEqual({});
    expect(vencimentoOriginalAoTrocar({ dataVencimento: d("2026-12-10"), vencimentoOriginal: null }, undefined)).toEqual({});
    expect(vencimentoOriginalAoTrocar({ dataVencimento: null, vencimentoOriginal: null }, d("2026-12-10"))).toEqual({});
  });

  it("apagar o vencimento também é troca (o original fica gravado)", () => {
    expect(chave(vencimentoOriginalAoTrocar({ dataVencimento: d("2026-12-10"), vencimentoOriginal: null }, null))).toBe("2026-12-10");
  });

  it("vencimento antigo fora da meia-noite UTC: vale o dia civil", () => {
    // 10/12 às 03:00 UTC (meia-noite em Brasília, gravação antiga)
    const antigo = new Date("2026-12-10T03:00:00.000Z");
    expect(vencimentoOriginalAoTrocar({ dataVencimento: antigo, vencimentoOriginal: null }, d("2026-12-10"))).toEqual({});
    expect(chave(vencimentoOriginalAoTrocar({ dataVencimento: antigo, vencimentoOriginal: null }, d("2026-12-11")))).toBe("2026-12-10");
  });
});

describe("vencimentoOriginalDa", () => {
  it("o gravado; sem ele, o próprio vencimento (nunca mudou)", () => {
    expect(vencimentoOriginalDa({ dataVencimento: d("2026-12-20"), vencimentoOriginal: d("2026-12-10") })).toEqual(d("2026-12-10"));
    expect(vencimentoOriginalDa({ dataVencimento: d("2026-12-20"), vencimentoOriginal: null })).toEqual(d("2026-12-20"));
    expect(vencimentoOriginalDa({ dataVencimento: null })).toBeNull();
  });
});
