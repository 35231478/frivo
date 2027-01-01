import { describe, it, expect } from "vitest";
import { OPCOES_DIA_DO_MES, rotuloDiaDoMes, rotuloDiaCurto, dataPrimeiraVenda, dataTermino, textoVigencia, vencimentoDoContrato } from "@/lib/orcamentos/recorrencia";

describe("venda recorrente: regras da recorrência", () => {
  it("dias de 1 a 30 e o último dia do mês (31)", () => {
    expect(OPCOES_DIA_DO_MES).toHaveLength(31);
    expect(OPCOES_DIA_DO_MES[0]).toEqual({ valor: 1, rotulo: "1º dia do mês" });
    expect(OPCOES_DIA_DO_MES[30]).toEqual({ valor: 31, rotulo: "Último dia do mês" });
    expect([rotuloDiaDoMes(null), rotuloDiaDoMes(12), rotuloDiaDoMes(31)]).toEqual([null, "12º dia do mês", "Último dia do mês"]);
    expect([rotuloDiaCurto(5), rotuloDiaCurto(31), rotuloDiaCurto(null)]).toEqual(["Dia 5", "Último dia do mês", null]);
  });

  it("primeira venda: o dia da geração no mês do início, limitado ao fim do mês; já passou = o próprio início", () => {
    expect(dataPrimeiraVenda("2027-01-03", 10)).toBe("2027-01-10");
    expect(dataPrimeiraVenda("2027-01-20", 10)).toBe("2027-01-20");
    expect(dataPrimeiraVenda("2027-02-01", 31)).toBe("2027-02-28");
    expect(dataPrimeiraVenda("2028-02-01", 30)).toBe("2028-02-29");
    expect([dataPrimeiraVenda("", 5), dataPrimeiraVenda("2027-01-01", null)]).toEqual([null, null]);
  });

  it("término e vigência total; sem vigência = indeterminado", () => {
    expect(dataTermino("2027-01-20", 12)).toBe("2028-01-19");
    expect(dataTermino("2027-01-20", null)).toBeNull();
    expect([textoVigencia(6), textoVigencia(12), textoVigencia(18), textoVigencia(36), textoVigencia(null)]).toEqual(["6 meses", "1 ano", "1 ano e 6 meses", "3 anos", "Indeterminada"]);
  });

  it("vencer sempre no dia vira dia fixo do mês no contrato; vazio vence no dia da geração (como antes)", () => {
    expect(vencimentoDoContrato({ diaFaturamento: 5, diaVencimentoContrato: 10 })).toEqual({ diaVencimento: 10, tipoVencimento: "DIA_FIXO_MES", diaFixoMes: 10 });
    expect(vencimentoDoContrato({ diaFaturamento: 5, diaVencimentoContrato: null })).toEqual({ diaVencimento: 5, tipoVencimento: "DIAS_APOS_FATURAMENTO", diasAposVencimento: 0 });
    // Gera no dia 1: vence no dia 1, e não 30 dias depois
    expect(vencimentoDoContrato({ diaFaturamento: 1, diaVencimentoContrato: null })).toMatchObject({ diasAposVencimento: 0 });
    // Sem dia da geração, vale o do cliente, como antes
    expect(vencimentoDoContrato({ diaFaturamento: null, diaVencimentoContrato: null })).toEqual({ diaVencimento: null });
  });
});
