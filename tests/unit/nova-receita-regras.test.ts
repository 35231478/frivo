/**
 * Nova receita (Parte 1 de Contas a receber) — regras puras: parcelamento À vista/1x…48x, 1º vencimento
 * sugerido, intervalo mensal ou a cada N dias, e o número "2/3" em lista, gaveta e boleto.
 */
import { describe, expect, it } from "vitest";
import {
  DIAS_PRIMEIRO_VENCIMENTO, INTERVALO_MENSAL, OPCOES_PARCELAMENTO, descricaoParcela, dividirEmParcelas, geraParcelas,
  mensagemBoletoDaConta, motivoIntervaloInvalido, resumoDoLancamento, rotuloNoConjunto, rotuloParcela, rotuloParcelamento,
  somaParcelas, somarDias, vencimentoDaParcela, vencimentoPadrao,
} from "@/lib/financeiro/parcelas";

describe("somar dias", () => {
  it("dia civil, atravessando mês, ano e fevereiro bissexto", () => {
    expect(somarDias("2026-12-09", 30)).toBe("2027-01-08");
    expect(somarDias("2028-02-28", 1)).toBe("2028-02-29");
    expect(somarDias("2027-02-28", 1)).toBe("2027-03-01");
    expect(somarDias("2026-12-09T15:00:00.000Z", 0)).toBe("2026-12-09");
  });
});

describe("intervalo entre parcelas", () => {
  it("mensal é o padrão e mantém o que já existia", () => {
    expect(dividirEmParcelas(300, 3, "2026-12-31")).toEqual(dividirEmParcelas(300, 3, "2026-12-31", INTERVALO_MENSAL));
    expect(vencimentoDaParcela("2027-01-31", 1)).toBe("2027-02-28");
  });

  it("a cada N dias conta a partir do 1º vencimento", () => {
    const ps = dividirEmParcelas(100, 3, "2026-12-20", { tipo: "DIAS", dias: 15 });
    expect(ps.map((p) => p.vencimento)).toEqual(["2026-12-20", "2027-01-04", "2027-01-19"]);
    expect(somaParcelas(ps)).toBe(100);
    expect(ps.map((p) => p.valor)).toEqual([33.34, 33.33, 33.33]);
  });

  it("dias de 1 a 365, inteiros", () => {
    expect(motivoIntervaloInvalido(INTERVALO_MENSAL)).toBeNull();
    expect(motivoIntervaloInvalido({ tipo: "DIAS", dias: 1 })).toBeNull();
    expect(motivoIntervaloInvalido({ tipo: "DIAS", dias: 365 })).toBeNull();
    for (const dias of [0, -5, 366, 7.5, Number.NaN]) expect(motivoIntervaloInvalido({ tipo: "DIAS", dias })).toMatch(/1 a 365/);
  });
});

describe("parcelamento da Nova receita", () => {
  it("opções: À vista, 1x até 48x", () => {
    expect(OPCOES_PARCELAMENTO).toHaveLength(49);
    expect(OPCOES_PARCELAMENTO[0]).toBe("AVISTA");
    expect(OPCOES_PARCELAMENTO[1]).toBe(1);
    expect(OPCOES_PARCELAMENTO.at(-1)).toBe(48);
    expect(rotuloParcelamento("AVISTA")).toBe("À vista");
    expect(rotuloParcelamento(12)).toBe("12x");
  });

  it("vencimento sugerido: à vista = competência; parcelado = competência + 30 dias", () => {
    expect(DIAS_PRIMEIRO_VENCIMENTO).toBe(30);
    expect(vencimentoPadrao("2026-12-09", "AVISTA")).toBe("2026-12-09");
    expect(vencimentoPadrao("2026-12-09", 1)).toBe("2027-01-08");
    expect(vencimentoPadrao("2026-12-09", 6)).toBe("2027-01-08");
  });

  it("só 2x em diante vira lançamento com parcelas; à vista e 1x são uma conta só", () => {
    expect(geraParcelas("AVISTA")).toBe(false);
    expect(geraParcelas(1)).toBe(false);
    expect(geraParcelas(2)).toBe(true);
    expect(geraParcelas(48)).toBe(true);
  });
});

describe("número da parcela no conjunto", () => {
  it("2/3 — função única", () => {
    expect(rotuloNoConjunto(2, 3)).toBe("2/3");
    expect(rotuloNoConjunto(null, 3)).toBeNull();
    // sem total (repetição sem fim do contas a pagar): só o número (componente-comum.md, item 4)
    expect(rotuloNoConjunto(5, null)).toBe("5");
    expect(rotuloNoConjunto(5, undefined)).toBe("5");
    expect(rotuloParcela({ parcelaNumero: 2, parcelaTotal: 3 })).toBe("Parcela 2/3");
    expect(rotuloParcela({})).toBeNull();
  });

  it("a descrição gravada continua com o sufixo (e-mail e WhatsApp mandam assim)", () => {
    expect(descricaoParcela("Manutenção", 2, 3)).toBe("Manutenção — parcela 2/3");
  });

  it("na lista: o número na frente e sem repetir o sufixo", () => {
    expect(resumoDoLancamento({ descricao: "Manutenção — parcela 2/3", parcelaNumero: 2, parcelaTotal: 3 })).toBe("2/3 - Manutenção");
    expect(resumoDoLancamento({ descricao: "Manutenção", parcelaNumero: 2, parcelaTotal: 3 })).toBe("2/3 - Manutenção");
    expect(resumoDoLancamento({ descricao: "Venda — parcela única" })).toBe("Venda — parcela única");
    expect(resumoDoLancamento({ descricao: "Contrato — parcela 1/2 de março — parcela 2/3", parcelaNumero: 2, parcelaTotal: 3 }))
      .toBe("2/3 - Contrato — parcela 1/2 de março");
  });

  it("boleto: a mensagem começa por \"Parcela 2/3\"", () => {
    const p = { parcelaNumero: 2, parcelaTotal: 3 };
    expect(mensagemBoletoDaConta(p, "Não receber após 30 dias")).toBe("Parcela 2/3. Não receber após 30 dias");
    expect(mensagemBoletoDaConta(p, "   ")).toBe("Parcela 2/3");
    expect(mensagemBoletoDaConta(p)).toBe("Parcela 2/3");
    expect(mensagemBoletoDaConta({}, " Obrigado ")).toBe("Obrigado");
    expect(mensagemBoletoDaConta({}, "")).toBeUndefined();
  });
});

describe("campo de dinheiro", () => {
  it("lê o que a pessoa digita ou cola", async () => {
    const { lerDinheiro, textoDinheiro, limparDigitacaoDinheiro } = await import("@/lib/ui/dinheiro");
    expect(lerDinheiro("1.850,00")).toBe(1850);
    expect(lerDinheiro("1850,5")).toBe(1850.5);
    expect(lerDinheiro("R$ 0,05")).toBe(0.05);
    expect(lerDinheiro("1850.50")).toBe(1850.5);
    expect(lerDinheiro("1.850")).toBe(1850);
    expect(lerDinheiro("1.234.567,891")).toBe(1234567.89);
    expect(lerDinheiro("")).toBeNull();
    expect(lerDinheiro(",")).toBeNull();
    expect(lerDinheiro("1,2,3")).toBeNull();
    expect(textoDinheiro(1850.5)).toBe("1.850,50");
    expect(textoDinheiro(null)).toBe("");
    expect(limparDigitacaoDinheiro("R$ 1a.850,00")).toBe("1.850,00");
  });
});

describe("histórico da edição", () => {
  it("competência, código de referência e NSU entram no \"Editada\"", async () => {
    const { descreverAlteracoes } = await import("@/lib/financeiro/conta-receber-gestao");
    expect(descreverAlteracoes(
      { dataCompetencia: null, codigoReferencia: null, nsu: "123" },
      { dataCompetencia: "2026-12-01", codigoReferencia: "PC-4471", nsu: "123" },
    )).toBe("Competência: — → 01/12/2026; Código de referência: — → PC-4471");
  });
});
