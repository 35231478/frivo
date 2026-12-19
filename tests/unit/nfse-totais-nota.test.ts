import { describe, expect, it } from "vitest";
import { tipoDePessoa, totaisDaNota } from "@/lib/nfse/totais-nota";

describe("totaisDaNota: o painel \"Totais da nota fiscal\"", () => {
  it("ISS pela empresa: o líquido é o serviço menos o desconto e as retenções", () => {
    const t = totaisDaNota({ valorServicos: 400, valorDesconto: 40, aliquotaIss: 5, issRetido: false, retencoes: [{ chave: "inss", rotulo: "INSS", aliquota: 11, valor: 39.6 }, { chave: "csrf", rotulo: "CSRF", aliquota: 4.65, valor: 16.74 }] });
    expect(t).toEqual({ valorServicos: 400, desconto: 40, base: 360, iss: 18, issRetido: false, inss: 39.6, subtraem: 56.34, liquido: 303.66, ibscbs: null, totalNota: 303.66 });
  });
  it("ISS retido pelo cliente: o ISS também subtrai", () => {
    const t = totaisDaNota({ valorServicos: 600, valorDesconto: 0, aliquotaIss: 2.5, issRetido: true });
    expect(t).toMatchObject({ iss: 15, inss: 0, subtraem: 15, liquido: 585 });
  });
  it("arredonda em centavos (sem dízima de ponto flutuante)", () => {
    const t = totaisDaNota({ valorServicos: 0.1 + 0.2, valorDesconto: 0, aliquotaIss: 3, issRetido: true });
    expect(t.base).toBe(0.3);
    expect(t.iss).toBe(0.01);
    expect(t.liquido).toBe(0.29);
  });
  it("sem alíquota, ISS zero", () => {
    expect(totaisDaNota({ valorServicos: 100, valorDesconto: 0, aliquotaIss: null, issRetido: false })).toMatchObject({ iss: 0, liquido: 100 });
  });
  it("tipo de pessoa pelo documento", () => {
    expect(tipoDePessoa("123.456.789-09")).toBe("FISICA");
    expect(tipoDePessoa("11.222.333/0001-81")).toBe("JURIDICA");
  });
});
