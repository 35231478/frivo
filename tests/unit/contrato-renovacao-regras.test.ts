/**
 * Proposta 5.4 (CT-03, CT-07, CT-08): a regra pura da renovação do contrato (lib/contratos/renovacao).
 *  - os dias de aviso da empresa (padrão de fábrica 60; vazio ou fora da faixa = o padrão);
 *  - a sugestão do fim novo (12 meses, sem pular de mês no fim de fevereiro);
 *  - quem se renova, a situação da vigência, o fim novo válido, o motivo do histórico e o reajuste que vai junto.
 */
import { describe, expect, it } from "vitest";
import {
  CONTRATO_AVISO_DIAS_PADRAO, chaveValida, contratoAvisoDiasSchema, dataDaChave, diasAvisoContrato, erroDoFimNovo,
  fimSugerido, indiceNaRenovacao, maisMeses, mesesDaVigencia, motivoDaRenovacao, podeRenovar, reajusteNaRenovacao, renovacaoSchema,
  situacaoDaVigencia, valorTotalDaVigencia,
} from "@/lib/contratos/renovacao";

describe("dias de aviso da empresa", () => {
  it("padrão de fábrica 60; vazio, negativo, quebrado ou acima de 365 = o padrão", () => {
    expect(CONTRATO_AVISO_DIAS_PADRAO).toBe(60);
    for (const v of [null, undefined, -1, 2.5, 366, Number.NaN]) expect(diasAvisoContrato(v as any)).toBe(60);
    for (const v of [0, 30, 60, 365]) expect(diasAvisoContrato(v)).toBe(v);
  });
  it("a rota aceita só inteiro de 0 a 365 e nada além do campo", () => {
    for (const ok of [{ avisoDias: 0 }, { avisoDias: 45 }, { avisoDias: 365 }]) expect(contratoAvisoDiasSchema.safeParse(ok).success).toBe(true);
    for (const ruim of [{ avisoDias: -1 }, { avisoDias: 366 }, { avisoDias: 2.5 }, { avisoDias: "30" }, { avisoDias: 30, outro: 1 }, {}]) {
      expect(contratoAvisoDiasSchema.safeParse(ruim).success, JSON.stringify(ruim)).toBe(false);
    }
  });
});

describe("datas", () => {
  it("chave válida só para dia que existe", () => {
    expect(chaveValida("2027-02-28")).toBe(true);
    expect(chaveValida("2028-02-29")).toBe(true);
    for (const ruim of ["2027-02-29", "2027-13-01", "2027-1-01", "", null, undefined, "31/08/2027"]) expect(chaveValida(ruim as any)).toBe(false);
  });
  it("12 meses depois, sem pular de mês no fim de fevereiro", () => {
    expect(fimSugerido("2026-12-31")).toBe("2027-12-31");
    expect(maisMeses("2027-01-31", 1)).toBe("2027-02-28");
    expect(maisMeses("2028-01-31", 1)).toBe("2028-02-29");
    expect(fimSugerido("2028-02-29")).toBe("2029-02-28");
    // termina no último dia do mês: continua no último dia, sem deixar 29/02 fora da vigência
    expect(fimSugerido("2027-02-28")).toBe("2028-02-29");
    expect(fimSugerido("2027-02-27")).toBe("2028-02-27");
    expect(dataDaChave("2027-08-31")).toBe("31/08/2027");
  });
});

describe("quem se renova e a situação da vigência", () => {
  it("só Ativo ou Em renovação e com fim de vigência", () => {
    expect(podeRenovar({ status: "ATIVO", dataFim: "2027-01-01" })).toBe(true);
    expect(podeRenovar({ status: "EM_RENOVACAO", dataFim: "2027-01-01" })).toBe(true);
    expect(podeRenovar({ status: "ATIVO", dataFim: null })).toBe(false);
    for (const s of ["SUSPENSO", "ENCERRADO", "CANCELADO", "AGUARDANDO_ASSINATURA"]) expect(podeRenovar({ status: s, dataFim: "2027-01-01" })).toBe(false);
  });
  it("vencido antes de hoje; vencendo de hoje até os dias de aviso; depois disso nada", () => {
    const hoje = "2026-12-08";
    expect(situacaoDaVigencia("2026-12-07", 60, hoje)).toBe("vencido");
    expect(situacaoDaVigencia("2026-12-08", 60, hoje)).toBe("vencendo");
    expect(situacaoDaVigencia("2027-02-06", 60, hoje)).toBe("vencendo");
    expect(situacaoDaVigencia("2027-02-07", 60, hoje)).toBeNull();
    // os dias da empresa mudam a janela
    expect(situacaoDaVigencia("2027-01-07", 30, hoje)).toBe("vencendo");
    expect(situacaoDaVigencia("2027-01-08", 30, hoje)).toBeNull();
    expect(situacaoDaVigencia("2026-12-08T00:00:00.000Z", 0, hoje)).toBe("vencendo");
    expect(situacaoDaVigencia(null, 60, hoje)).toBeNull();
  });
});

describe("fim novo, valor total e histórico", () => {
  it("o fim novo precisa ser depois do atual e até 10 anos", () => {
    expect(erroDoFimNovo("2026-12-31", "2027-12-31")).toBeNull();
    expect(erroDoFimNovo("2026-12-31", "2026-12-31")).toBe("O novo fim precisa ser depois de 31/12/2026.");
    expect(erroDoFimNovo("2026-12-31", "2026-06-30")).toContain("depois de 31/12/2026");
    expect(erroDoFimNovo("2026-12-31", "2036-12-31")).toBeNull();
    expect(erroDoFimNovo("2026-12-31", "2037-01-01")).toContain("10 anos");
    expect(erroDoFimNovo("2026-12-31", "2027-02-30")).toBe("Informe o novo fim da vigência.");
  });
  it("meses cobrados e valor total da vigência nova (a mesma conta do formulário)", () => {
    expect(mesesDaVigencia("2026-01-01", "2027-01-01")).toBe(12);
    expect(mesesDaVigencia("2026-01-01", "2026-12-31")).toBe(12);
    expect(mesesDaVigencia("2026-01-01", "2027-12-31")).toBe(24);
    expect(mesesDaVigencia("2026-01-01", null)).toBeNull();
    expect(valorTotalDaVigencia(1000, "2026-01-01", "2027-12-31", "MENSAL")).toBe(24000);
    expect(valorTotalDaVigencia(900, "2026-01-01", "2027-12-31", "TRIMESTRAL")).toBe(7200);
    expect(valorTotalDaVigencia(null, "2026-01-01", "2027-12-31", "MENSAL")).toBeNull();
  });
  it("o motivo do histórico diz a vigência antiga, a nova e o reajuste quando houve", () => {
    expect(motivoDaRenovacao("2026-12-31", "2027-12-31")).toBe("Renovação: vigência de 31/12/2026 para 31/12/2027");
    expect(motivoDaRenovacao("2026-12-31", "2027-12-31", "Reajuste de 5% aplicado.")).toBe(
      "Renovação: vigência de 31/12/2026 para 31/12/2027. Reajuste de 5% aplicado.",
    );
  });
  it("o corpo da renovação: datas válidas, reajuste opcional, nada além", () => {
    expect(renovacaoSchema.safeParse({ fimNovo: "2027-12-31", fimEsperado: "2026-12-31" }).success).toBe(true);
    expect(renovacaoSchema.safeParse({ fimNovo: "2027-12-31", fimEsperado: "2026-12-31", reajuste: { ano: 2027, valorEsperado: 1000 } }).success).toBe(true);
    expect(renovacaoSchema.safeParse({ fimNovo: "2027-12-31", fimEsperado: "2026-12-31", reajuste: null }).success).toBe(true);
    for (const ruim of [
      { fimNovo: "31/12/2027", fimEsperado: "2026-12-31" },
      { fimNovo: "2027-12-31" },
      { fimNovo: "2027-12-31", fimEsperado: "2026-12-31", status: "ATIVO" },
      { fimNovo: "2027-12-31", fimEsperado: "2026-12-31", reajuste: { ano: 2027 } },
    ]) expect(renovacaoSchema.safeParse(ruim).success, JSON.stringify(ruim)).toBe(false);
  });
});

describe("o reajuste que vai junto", () => {
  const sug = (situacao: string, aplicavel = true) => ({ situacao, percentual: 5, aplicavel } as any);
  it("o que já pode ser aplicado; o que ainda está longe, sem percentual ou sem aceite fica para Reajustes", () => {
    expect(reajusteNaRenovacao(null)).toBeNull();
    expect(reajusteNaRenovacao(sug("PENDENTE"))!.aplicavel).toBe(true);
    expect(reajusteNaRenovacao(sug("ADIADO"))!.aplicavel).toBe(true);
    expect(reajusteNaRenovacao(sug("EM_BREVE", false))!.aplicavel).toBe(false);
    expect(reajusteNaRenovacao({ ...sug("PENDENTE"), percentual: 0 })).toBeNull();
  });

  it("sem percentual combinado: vai o índice do contrato e o aniversário que espera; sem reajuste ligado, nada", () => {
    const espera = { ...sug("PENDENTE"), percentual: 0, aniversario: { ano: 2027, mes: 5 } };
    const ipca = { reajusteAtivo: true, reajusteIndice: "IPCA" };
    expect(indiceNaRenovacao(ipca, espera)).toEqual({ indice: "IPCA", aniversarioPendente: "mai/2027" });
    expect(indiceNaRenovacao(ipca, { ...espera, situacao: "EM_BREVE" })).toEqual({ indice: "IPCA", aniversarioPendente: null });
    expect(indiceNaRenovacao(ipca, { ...espera, percentual: 4 })).toEqual({ indice: "IPCA", aniversarioPendente: null });
    expect(indiceNaRenovacao(ipca, null)).toEqual({ indice: "IPCA", aniversarioPendente: null });
    expect(indiceNaRenovacao({ reajusteAtivo: false, reajusteIndice: "IPCA" }, espera)).toEqual({ indice: null, aniversarioPendente: null });
  });
});
