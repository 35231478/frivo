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

describe("D5: o proporcional e a multa sugeridos ao Encerrar (regras puras)", async () => {
  const e = await import("@/lib/contratos/encerramento");
  it("proporcional: valor × dias ÷ dias do mês, em centavos; fevereiro bissexto", () => {
    expect(e.diasNoMes(2028, 2)).toBe(29);
    expect(e.diasNoMes(2027, 2)).toBe(28);
    expect(e.proporcionalDosDias(1320, 14, 29)).toBe(637.24);
    expect(e.proporcionalDosDias(900, 10, 31)).toBe(290.32);
    expect(e.proporcionalDosDias(900, 31, 31)).toBe(900);
    expect(e.proporcionalDosDias(900, 40, 31)).toBe(900);
  });
  it("multa: só a cadastrada (tipo e valor maior que zero); % sobre o que sai ou valor fixo", () => {
    expect(e.multaCadastrada(null, 20)).toBeNull();
    expect(e.multaCadastrada("PERCENTUAL", 0)).toBeNull();
    expect(e.multaCadastrada("PERCENTUAL", null)).toBeNull();
    expect(e.multaCadastrada("PERCENTUAL", 20)).toEqual({ tipo: "PERCENTUAL", taxa: 20 });
    expect(e.valorDaMulta("PERCENTUAL", 20, 13200)).toBe(2640);
    expect(e.valorDaMulta("PERCENTUAL", 12.5, 1000.1)).toBe(125.01);
    expect(e.valorDaMulta("VALOR", 500, 99999)).toBe(500);
  });
  it("a conta do (i)", () => {
    expect(sp([e.contaDoProporcional({ valor: 1320, dias: 14, diasNoMes: 29, refAno: 2028, refMes: 2, proporcional: 637.24 })]))
      .toEqual(["R$ 1.320,00 × 14 de 29 dias de 02/2028 = R$ 637,24"]);
    expect(sp([e.contaDaMulta({ tipo: "PERCENTUAL", taxa: 12.5, base: 1000, cobrancas: 1, valor: 125 })]))
      .toEqual(["12,5% de R$ 1.000,00 (1 cobrança que sai) = R$ 125,00"]);
    expect(sp([e.contaDaMulta({ tipo: "VALOR", taxa: 500, base: 0, cobrancas: 3, valor: 500 })]))
      .toEqual(["Valor fixo da multa de rescisão do contrato: R$ 500,00"]);
  });
  it("o valor confirmado: maior que zero, até 2 casas; o resto não lança nada", () => {
    expect(e.valorConfirmado(637.244)).toBe(637.24);
    expect(e.valorConfirmado("1000,5")).toBe(1000.5);
    for (const v of [0, -1, "", "abc", null, undefined, Infinity, 1e9]) expect(e.valorConfirmado(v)).toBeNull();
  });
  it("com o proporcional sugerido, o aviso não manda editar a parcela", () => {
    expect(sp(avisosSaidaContrato({ osACancelar: [], previsoes: 0, valorPrevisoes: 0, ficam: 1, valorFicam: 900, proporcionalSugerido: true, osSeguem: [] }))).toEqual([
      "Fica 1 cobrança deste mês ou de antes (R$ 900,00), ainda não faturada: sai no Faturar o mês.",
    ]);
  });
});
