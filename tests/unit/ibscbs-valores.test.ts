/**
 * Reforma tributária, parte 4: os valores do IBS e da CBS no painel "Totais da nota fiscal". As fórmulas são as do
 * leiaute da NFS-e Nacional (vBC = vServ − desconto − ISS; valor = vBC × alíquota × (1 − redução); vTotNF = vLiq +
 * vCBS + vIBSTot); as alíquotas aqui são só exemplos de teste (no sistema, vêm dos Dados fiscais da empresa).
 */
import { describe, expect, it } from "vitest";
import { aliquotasCompletas, aliquotasGravadas, destacaIbsCbs, ibscbsDaEmpresa, percentualIbsCbs, valoresIbsCbs } from "@/lib/nfse/ibscbs-valores";
import { totaisDaNota } from "@/lib/nfse/totais-nota";

const ALIQ = { ibsUf: 0.05, ibsMun: 0.05, cbs: 0.9 };
const NOTA = { valorServicos: 1000, valorDesconto: 0, iss: 50 };

describe("quem destaca o IBS e a CBS", () => {
  it("Lucro Presumido e Lucro Real sempre; Simples só com o regime regular; MEI e sem regime, não", () => {
    expect(destacaIbsCbs("LUCRO_PRESUMIDO", null)).toBe(true);
    expect(destacaIbsCbs("LUCRO_REAL", false)).toBe(true);
    expect(destacaIbsCbs("SIMPLES_NACIONAL", true)).toBe(true);
    expect(destacaIbsCbs("SIMPLES_NACIONAL", false)).toBe(false);
    expect(destacaIbsCbs("SIMPLES_NACIONAL", null)).toBe(false);
    expect(destacaIbsCbs("MEI", true)).toBe(false);
    expect(destacaIbsCbs(null, true)).toBe(false);
  });
  it("as alíquotas gravadas (Decimal) viram número; completas só com as três", () => {
    const a = aliquotasGravadas({ ibsAliquotaUf: { toString: () => "0.0500" }, ibsAliquotaMun: null, cbsAliquota: 0.9 });
    expect(a).toEqual({ ibsUf: 0.05, ibsMun: null, cbs: 0.9 });
    expect(aliquotasCompletas(a)).toBe(false);
    expect(aliquotasCompletas(ALIQ)).toBe(true);
    expect(ibscbsDaEmpresa({ regimeTributario: "SIMPLES_NACIONAL", ibscbsRegimeRegular: true, ibsAliquotaUf: 0.05, ibsAliquotaMun: 0.05, cbsAliquota: 0.9 }))
      .toEqual({ destaca: true, aliquotas: ALIQ });
    expect(ibscbsDaEmpresa(null)).toEqual({ destaca: false, aliquotas: { ibsUf: null, ibsMun: null, cbs: null } });
  });
});

describe("valoresIbsCbs", () => {
  it("CST 000: base sem o ISS, IBS estadual + municipal e CBS, em centavos", () => {
    expect(valoresIbsCbs({ classTrib: "000001", destaca: true, aliquotas: ALIQ, ...NOTA })).toEqual({
      tipo: "valores", base: 950, aliquotaIbsUf: 0.05, aliquotaIbsMun: 0.05, aliquotaCbs: 0.9, reducaoIbs: 0, reducaoCbs: 0,
      ibsUf: 0.48, ibsMun: 0.48, ibs: 0.96, cbs: 8.55,
    });
  });
  it("CST 200: a alíquota efetiva tem a redução da tabela oficial (200052: 30%)", () => {
    const v = valoresIbsCbs({ classTrib: "200052", destaca: true, aliquotas: ALIQ, ...NOTA });
    expect(v).toMatchObject({ tipo: "valores", reducaoIbs: 30, reducaoCbs: 30, aliquotaIbsUf: 0.035, aliquotaCbs: 0.63, ibsUf: 0.33, cbs: 5.99 });
  });
  it("desconto incondicionado também sai da base", () => {
    expect(valoresIbsCbs({ classTrib: "000001", destaca: true, aliquotas: ALIQ, valorServicos: 1000, valorDesconto: 100, iss: 45 }))
      .toMatchObject({ base: 855, cbs: 7.7 });
  });
  it("CST de regra própria (010, 011, 221, 515, 550): o valor é o da Sefin", () => {
    for (const c of ["010001", "011003", "221001", "515001", "550016"]) {
      expect(valoresIbsCbs({ classTrib: c, destaca: true, aliquotas: ALIQ, ...NOTA })).toEqual({ tipo: "sefin", cst: c.slice(0, 3) });
    }
  });
  it("sem nada: sem classificação, CST sem tributação, quem não destaca ou código fora da tabela", () => {
    expect(valoresIbsCbs({ classTrib: null, destaca: true, aliquotas: ALIQ, ...NOTA })).toBeNull();
    expect(valoresIbsCbs({ classTrib: "410001", destaca: true, aliquotas: ALIQ, ...NOTA })).toBeNull();
    expect(valoresIbsCbs({ classTrib: "000001", destaca: false, aliquotas: ALIQ, ...NOTA })).toBeNull();
    expect(valoresIbsCbs({ classTrib: "999999", destaca: true, aliquotas: ALIQ, ...NOTA })).toBeNull();
  });
  it("destaca, mas falta alíquota: avisa em vez de calcular", () => {
    expect(valoresIbsCbs({ classTrib: "000001", destaca: true, aliquotas: { ...ALIQ, cbs: null }, ...NOTA })).toEqual({ tipo: "sem-aliquotas" });
    expect(valoresIbsCbs({ classTrib: "000001", destaca: true, aliquotas: null, ...NOTA })).toEqual({ tipo: "sem-aliquotas" });
  });
  it("alíquota zero informada calcula zero (não é o mesmo que vazia)", () => {
    expect(valoresIbsCbs({ classTrib: "000001", destaca: true, aliquotas: { ibsUf: 0, ibsMun: 0, cbs: 0 }, ...NOTA })).toMatchObject({ tipo: "valores", ibs: 0, cbs: 0 });
  });
  it("percentual para a tela", () => {
    expect([percentualIbsCbs(0.05), percentualIbsCbs(0.9), percentualIbsCbs(0.035), percentualIbsCbs(8.8)]).toEqual(["0,05%", "0,9%", "0,035%", "8,8%"]);
  });
});

describe("totaisDaNota com IBS e CBS", () => {
  it("por fora: o líquido não muda e o total da nota soma o IBS e a CBS (vTotNF)", () => {
    const t = totaisDaNota({ valorServicos: 1000, valorDesconto: 0, aliquotaIss: 5, issRetido: false, retencoes: [{ chave: "ir", rotulo: "IR", aliquota: 1.5, valor: 15 }],
      ibscbs: { classTrib: "000001", destaca: true, aliquotas: ALIQ } });
    expect(t).toMatchObject({ iss: 50, subtraem: 15, liquido: 985, totalNota: 994.51 });
    expect(t.ibscbs).toMatchObject({ tipo: "valores", base: 950, ibs: 0.96, cbs: 8.55 });
  });
  it("ISS retido: a base do IBS/CBS também tira o ISS", () => {
    const t = totaisDaNota({ valorServicos: 1000, valorDesconto: 0, aliquotaIss: 5, issRetido: true, ibscbs: { classTrib: "000001", destaca: true, aliquotas: ALIQ } });
    expect(t).toMatchObject({ liquido: 950, totalNota: 959.51 });
  });
  it("Simples sem regime regular: sem valores, total igual ao líquido", () => {
    const t = totaisDaNota({ valorServicos: 1000, valorDesconto: 0, aliquotaIss: 5, issRetido: false, ibscbs: { classTrib: "000001", destaca: false, aliquotas: ALIQ } });
    expect(t).toMatchObject({ ibscbs: null, liquido: 1000, totalNota: 1000 });
  });
  it("CST da Sefin ou sem alíquotas: o total fica no líquido", () => {
    expect(totaisDaNota({ valorServicos: 100, valorDesconto: 0, aliquotaIss: 5, issRetido: false, ibscbs: { classTrib: "550016", destaca: true, aliquotas: ALIQ } }))
      .toMatchObject({ ibscbs: { tipo: "sefin", cst: "550" }, totalNota: 100 });
    expect(totaisDaNota({ valorServicos: 100, valorDesconto: 0, aliquotaIss: 5, issRetido: false, ibscbs: { classTrib: "000001", destaca: true, aliquotas: null } }))
      .toMatchObject({ ibscbs: { tipo: "sem-aliquotas" }, totalNota: 100 });
  });
});
