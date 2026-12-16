/**
 * Contratos PR3 (como no CA) — regras puras: "Parcela X de N" pela vigência e periodicidade, o histórico das cobranças
 * por ano e o último reajuste aplicado.
 */
import { describe, expect, it } from "vitest";
import { cobrancasPorAno, parcelaDoContrato, textoParcela, ultimoReajuste } from "@/lib/contratos/parcela";

describe("Parcela X de N", () => {
  it("mensal de 12 meses: a 1ª é a do início, a 12ª a última; antes do início ou depois do fim, nenhuma", () => {
    const c = { dataInicio: "2026-01-10", dataFim: "2027-01-10", periodicidade: "MENSAL" };
    expect(parcelaDoContrato(c, 2026, 1)).toEqual({ numero: 1, total: 12 });
    expect(parcelaDoContrato(c, 2026, 12)).toEqual({ numero: 12, total: 12 });
    expect(parcelaDoContrato(c, 2025, 12)).toBeNull();
    expect(parcelaDoContrato(c, 2027, 1)).toBeNull();
    expect(textoParcela({ numero: 3, total: 12 })).toBe("Parcela 3 de 12");
  });
  it("trimestral: 4 cobranças no ano, contadas no passo; indeterminado: só o número", () => {
    const t = { dataInicio: new Date("2026-03-01T00:00:00Z"), dataFim: new Date("2027-02-28T00:00:00Z"), periodicidade: "TRIMESTRAL" };
    expect(parcelaDoContrato(t, 2026, 3)).toEqual({ numero: 1, total: 4 });
    expect(parcelaDoContrato(t, 2026, 6)).toEqual({ numero: 2, total: 4 });
    expect(parcelaDoContrato(t, 2026, 12)).toEqual({ numero: 4, total: 4 });
    const sem = { dataInicio: "2025-06-01", dataFim: null, periodicidade: "MENSAL" };
    expect(parcelaDoContrato(sem, 2026, 6)).toEqual({ numero: 13, total: null });
    expect(textoParcela({ numero: 13, total: null })).toBe("Parcela 13");
  });
});

describe("cobranças por ano e último reajuste", () => {
  it("agrupa pelo ano da competência (sem ela, o do vencimento); recebido e a receber pelo saldo; mais recente primeiro", () => {
    const anos = cobrancasPorAno([
      { valor: 1000, valorRecebido: 1000, status: "RECEBIDO", refAno: 2025, dataVencimento: "2026-01-05" },
      { valor: 1000, valorRecebido: 0, status: "RECEBIDO", refAno: 2026, dataVencimento: "2026-02-05" }, // recebida antiga: o valor inteiro
      { valor: 1000, valorRecebido: 400, status: "A_RECEBER", refAno: 2026, dataVencimento: "2026-03-05" },
      { valor: 1000, status: "PREVISTO", refAno: null, dataVencimento: "2027-01-05" },
    ]);
    expect(anos).toEqual([
      { ano: 2027, cobrancas: 1, valor: 1000, recebido: 0, aReceber: 1000 },
      { ano: 2026, cobrancas: 2, valor: 2000, recebido: 1400, aReceber: 600 },
      { ano: 2025, cobrancas: 1, valor: 1000, recebido: 1000, aReceber: 0 },
    ]);
  });
  it("o último aplicado, pela data; o dispensado não conta; nenhum = null", () => {
    const rs = [
      { id: "a", data: "2025-01-10", situacao: "APLICADO" },
      { id: "b", data: "2026-01-10", situacao: "DISPENSADO" },
      { id: "c", data: "2025-07-01" },
    ];
    expect(ultimoReajuste(rs)?.id).toBe("c");
    expect(ultimoReajuste([{ id: "x", data: "2026-01-10", situacao: "DISPENSADO" }])).toBeNull();
  });
});
