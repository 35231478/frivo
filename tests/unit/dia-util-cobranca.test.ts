/** O dia útil da cobrança (lib/financeiro/dia-util-cobranca): o boleto sem juros no dia útil seguinte e a régua só em dia útil, como no Conta Azul. */
import { describe, expect, it } from "vitest";
import {
  diaUtilAnterior, diaUtilSeguinte, ehDiaUtilDaCobranca, passouDoPrazo, SEM_FERIADOS, textoSemJuros, ultimoDiaSemJuros, type FeriadosDaEmpresa,
} from "@/lib/financeiro/dia-util-cobranca";
import { decidirEmDiaUtil, etapaDoTexto, REGUA_PADRAO } from "@/lib/financeiro/regua-cobranca";
import { sugestaoEncargos, type EncargosPorMeio } from "@/lib/financeiro/cobranca-encargos";

// Abril de 2027: 10 é sábado, 15 (quinta) é o feriado da cidade, 21 (quarta) é Tiradentes
const CIDADE: FeriadosDaEmpresa = { datas: new Set(), todoAno: new Set(["04-15"]) };

describe("o último dia para pagar o boleto sem juros", () => {
  it.each([
    ["2027-04-09", "2027-04-09"], // sexta
    ["2027-04-10", "2027-04-12"], // sábado
    ["2027-04-11", "2027-04-12"], // domingo
    ["2027-04-21", "2027-04-22"], // feriado nacional
    ["2027-04-15", "2027-04-16"], // feriado que a empresa cadastrou
    ["2027-02-06", "2027-02-10"], // sábado de Carnaval
    ["2027-05-27", "2027-05-28"], // Corpus Christi
  ])("vence em %s, paga até %s", (vence, ate) => {
    expect(ultimoDiaSemJuros(vence, true, CIDADE)).toBe(ate);
    // O Pix vale o vencimento
    expect(ultimoDiaSemJuros(vence, false, CIDADE)).toBe(vence);
    expect(passouDoPrazo(vence, ate, true, CIDADE)).toBe(false);
  });
  it("sem o cadastro, o feriado da cidade é dia comum", () => {
    expect(ultimoDiaSemJuros("2027-04-15", true, SEM_FERIADOS)).toBe("2027-04-15");
    expect(ehDiaUtilDaCobranca("2027-04-15", SEM_FERIADOS)).toBe(true);
  });
  it("anterior e seguinte", () => {
    expect(diaUtilAnterior("2027-04-11", CIDADE)).toBe("2027-04-09");
    expect(diaUtilSeguinte("2027-04-11", CIDADE)).toBe("2027-04-12");
  });
  it("o texto aparece do vencimento ao último dia, e só no boleto", () => {
    expect(textoSemJuros("2027-04-10", "2027-04-07", true, CIDADE)).toBe("sem juros até segunda, 12/04");
    expect(textoSemJuros("2027-04-10", "2027-04-12", true, CIDADE)).toBe("sem juros até hoje");
    expect(textoSemJuros("2027-04-10", "2027-04-13", true, CIDADE)).toBeNull();
    expect(textoSemJuros("2027-04-10", "2027-04-12", false, CIDADE)).toBeNull();
    expect(textoSemJuros("2027-04-09", "2027-04-09", true, CIDADE)).toBeNull();
  });
});

describe("a multa e os juros sugeridos no recebimento", () => {
  const e = { multaPercentual: 2, jurosPercentualMes: 1 }, padrao: EncargosPorMeio = { BOLETO: e, PIX: e };
  const s = (forma: string, vencimento: string, dataRecebimento: string) => sugestaoEncargos({ valor: 500, vencimento, dataRecebimento, forma, padrao, feriados: CIDADE });
  it("boleto de sábado pago na segunda: nada", () => { expect(s("BOLETO", "2027-04-10", "2027-04-12")).toBeNull(); });
  it("feriado da cidade, pago no dia seguinte: nada", () => { expect(s("BOLETO", "2027-04-15", "2027-04-16")).toBeNull(); });
  it("passou do dia útil seguinte: conta desde o vencimento", () => { expect(s("BOLETO", "2027-04-10", "2027-04-13")).toEqual({ meio: "BOLETO", dias: 3, multa: 10, juros: 0.5 }); });
  it("o Pix de sábado pago na segunda tem multa e juros", () => { expect(s("PIX", "2027-04-10", "2027-04-12")).toMatchObject({ dias: 2, multa: 10 }); });
});

describe("a régua só em dia útil", () => {
  const d = (hoje: string, vencimento: string, o: { boleto?: boolean; regua?: readonly number[]; enviadas?: number[] } = {}) =>
    decidirEmDiaUtil({ regua: o.regua ?? REGUA_PADRAO, maxEnvios: 4, enviadas: o.enviadas ?? [], hoje, vencimento, boleto: o.boleto ?? true, feriados: CIDADE });
  const nada = { motivo: "FORA_DA_ETAPA" };
  it("fim de semana, feriado nacional e feriado da cidade: nada sai", () => {
    for (const hoje of ["2027-04-10", "2027-04-11", "2027-04-15", "2027-04-21"]) expect(d(hoje, hoje), hoje).toEqual(nada);
  });
  it("o boleto de sábado: o lembrete do dia sai na segunda, e o atraso conta depois dela", () => {
    expect(d("2027-04-09", "2027-04-10", { enviadas: [-3] })).toEqual({ motivo: "JA_ENVIADA", etapa: -3 });
    expect(d("2027-04-12", "2027-04-10", { enviadas: [-3] })).toEqual({ etapa: 0 });
    expect(d("2027-04-12", "2027-04-10", { regua: [0, 1] })).toEqual({ etapa: 0 });
    expect(d("2027-04-13", "2027-04-10", { regua: [0, 1], enviadas: [0] })).toEqual({ etapa: 1 });
    expect(d("2027-04-13", "2027-04-10", { enviadas: [-3, 0] })).toEqual({ etapa: 3 });
  });
  it("o Pix de sábado: o lembrete do dia sai na sexta, e na segunda não sai mais", () => {
    expect(d("2027-04-09", "2027-04-10", { boleto: false, enviadas: [-3] })).toEqual({ etapa: 0 });
    expect(d("2027-04-09", "2027-04-10", { boleto: false, enviadas: [-3, 0] })).toEqual({ motivo: "JA_ENVIADA", etapa: 0 });
    expect(d("2027-04-12", "2027-04-10", { boleto: false, enviadas: [-3] })).toEqual(nada);
    // Com a etapa da véspera na régua, é ela que sai
    expect(d("2027-04-09", "2027-04-10", { boleto: false, regua: [-1, 0, 3] })).toEqual({ etapa: -1 });
  });
  it("a etapa que cai no fim de semana sai na segunda", () => {
    expect(d("2027-04-12", "2027-04-14")).toEqual({ etapa: -3 });
    expect(d("2027-04-12", "2027-04-08", { enviadas: [-3, 0] })).toEqual({ etapa: 3 });
  });
  it("o feriado emendado não perde a etapa: sábado de Carnaval, sai na quarta", () => {
    expect(d("2027-02-10", "2027-02-02", { regua: [4], boleto: false })).toEqual({ etapa: 4 });
  });
  it("fora da janela continua fora", () => {
    expect(d("2027-04-20", "2027-04-05", { enviadas: [] })).toEqual(nada);
  });
  it("vencimento em dia útil: nada muda", () => {
    expect(d("2027-04-08", "2027-04-08")).toEqual({ etapa: 0 });
    expect(d("2027-04-09", "2027-04-08")).toEqual({ etapa: 0 }); // a rotina que falhou no dia manda no seguinte
  });
  it("o lembrete do dia que sai com a conta vencida usa o texto do atraso", () => {
    expect(etapaDoTexto(0, true)).toBe(1);
    expect(etapaDoTexto(0, false)).toBe(0);
    expect(etapaDoTexto(7, true)).toBe(7);
  });
});
