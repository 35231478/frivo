/**
 * Contrato por 14 meses (as regras puras): o aviso da saída de Ativo diz o que sai e o que fica (como no Conta Azul, a
 * parcela atual fica), e a receita do contrato vale pelo mês que ela cobra (refAno/refMes), não pelo vencimento da fatura.
 * O roteiro inteiro, com o banco: tests/unit/contrato-14-meses-pg.test.ts.
 */
import { describe, expect, it } from "vitest";
import { avisosSaidaContrato } from "@/lib/cadastros/regras-arquivar";
import { diaDaDespesa, diaDaReceita } from "@/lib/financeiro/competencia";

const sp = (a: string[]) => a.map((t) => t.replace(/\u00a0/g, " "));

describe("saída de Ativo: o que sai e o que fica", () => {
  it("uma cobrança fica (a do mês), as próximas saem", () => {
    expect(sp(avisosSaidaContrato({ osACancelar: [], previsoes: 10, valorPrevisoes: 13200, ficam: 1, valorFicam: 637.24, osSeguem: [] }))).toEqual([
      "Cancela 10 previsões de cobrança em aberto (R$ 13.200,00): o que já foi faturado ou recebido não muda.",
      "Fica 1 cobrança deste mês ou de antes (R$ 637,24), ainda não faturada: sai no Faturar o mês.",
      "Para cobrar só a parte usada do mês, edite o valor só desta parcela antes de faturar.",
    ]);
  });

  it("várias ficam (meses passados ainda não faturados), no plural", () => {
    expect(sp(avisosSaidaContrato({ osACancelar: [], previsoes: 0, valorPrevisoes: 0, ficam: 2, valorFicam: 2400, osSeguem: [] }))).toEqual([
      "Ficam 2 cobranças deste mês ou de antes (R$ 2.400,00), ainda não faturadas: saem no Faturar o mês.",
      "Para cobrar só a parte usada do mês, edite o valor só desta parcela antes de faturar.",
    ]);
  });

  it("nada fica (Cancelado, ou tudo já faturado): só o aviso de sempre", () => {
    expect(sp(avisosSaidaContrato({ osACancelar: [], previsoes: 6, valorPrevisoes: 6000, ficam: 0, valorFicam: 0, osSeguem: [] }))).toEqual([
      "Cancela 6 previsões de cobrança em aberto (R$ 6.000,00): o que já foi faturado ou recebido não muda.",
    ]);
  });
});

describe("a competência da receita do contrato", () => {
  const criadoEm = new Date("2027-02-03T15:00:00Z");
  it("a mensalidade de janeiro faturada em 03/02 é receita de janeiro", () => {
    expect(diaDaReceita({ dataVencimento: new Date("2027-02-03T00:00:00Z"), criadoEm, refAno: 2027, refMes: 1 })).toBe("2027-01-03");
  });
  it("o dia do vencimento é limitado ao fim do mês de referência", () => {
    expect(diaDaReceita({ dataVencimento: new Date("2028-03-31T00:00:00Z"), criadoEm, refAno: 2028, refMes: 2 })).toBe("2028-02-29");
  });
  it("a data de competência informada vale antes de tudo; sem referência, o vencimento", () => {
    expect(diaDaReceita({ dataCompetencia: new Date("2027-05-20T00:00:00Z"), dataVencimento: new Date("2027-06-03T00:00:00Z"), criadoEm, refAno: 2027, refMes: 1 })).toBe("2027-05-20");
    expect(diaDaReceita({ dataVencimento: new Date("2027-06-03T00:00:00Z"), criadoEm })).toBe("2027-06-03");
  });
  it("a despesa recorrente segue a mesma regra de sempre", () => {
    expect(diaDaDespesa({ dataVencimento: new Date("2027-02-10T00:00:00Z"), criadoEm, refAno: 2027, refMes: 1 })).toBe("2027-01-10");
  });
});
