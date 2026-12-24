/** O valor total do contrato é a soma das cobranças reais: as feitas pelo valor delas, as próximas pelo valor de agora. */
import { describe, expect, it } from "vitest";
import { indiceDoMes, totalDasCobrancas, type ParcelaDoTotal } from "@/lib/contratos/total-vigencia";

const c = { periodicidade: "MENSAL", dataInicio: "2027-01-01", dataFim: "2028-12-31", valor: 504 };
const mes = (ano: number, m: number, valor: number, tipo: ParcelaDoTotal["tipo"]): ParcelaDoTotal => ({ i: indiceDoMes(ano, m), valor, tipo });
const doze = (ano: number, valor: number, tipo: ParcelaDoTotal["tipo"]) => Array.from({ length: 12 }, (_, k) => mes(ano, k + 1, valor, tipo));
const HOJE = indiceDoMes(2028, 1);

describe("valor total do contrato", () => {
  it("reajustado: o ano passado fica pelo valor antigo, e não pelos meses vezes o valor novo", () => {
    expect(totalDasCobrancas(c, [...doze(2027, 480, "COBRADA"), ...doze(2028, 504, "PREVISTA")], HOJE)).toBe(480 * 12 + 504 * 12);
    // as que ainda não nasceram valem o valor de agora
    expect(totalDasCobrancas(c, doze(2027, 480, "COBRADA"), HOJE)).toBe(480 * 12 + 504 * 12);
    // o mês de antes do Frivo, sem conta: o valor do contrato naquele mês
    expect(totalDasCobrancas(c, doze(2027, 480, "SEM_CONTA"), HOJE)).toBe(480 * 12 + 504 * 12);
  });
  it("cancelada não soma; combinada soma pelo valor dela; cobrança fora da vigência que ficou, também", () => {
    const ps = [...doze(2027, 480, "COBRADA").slice(1), mes(2027, 1, 480, "SEM_COBRANCA"), mes(2028, 2, 300, "PREVISTA"), mes(2029, 1, 100, "COBRADA"), { i: null, valor: 50, tipo: "COBRADA" as const }];
    expect(totalDasCobrancas(c, ps, HOJE)).toBe(480 * 11 + 300 + 504 * 11 + 100 + 50);
  });
  it("na edição, o valor e a vigência digitados só alcançam as parcelas abertas deste mês em diante", () => {
    const ps = [...doze(2027, 480, "COBRADA").slice(0, 11), mes(2027, 12, 480, "PREVISTA"), ...doze(2028, 504, "PREVISTA")];
    expect(totalDasCobrancas({ ...c, valor: 600 }, ps, HOJE, c)).toBe(480 * 12 + 600 * 12);
    expect(totalDasCobrancas({ ...c, dataFim: "2028-06-30" }, ps, HOJE, c)).toBe(480 * 12 + 504 * 6);
    expect(totalDasCobrancas({ ...c, dataFim: "2029-12-31" }, ps, HOJE, c)).toBe(480 * 12 + 504 * 24);
  });
  it("sem término ou sem valor não tem total; contrato novo é a cobrança vezes as cobranças", () => {
    expect(totalDasCobrancas({ ...c, dataFim: null }, [], HOJE)).toBeNull();
    expect(totalDasCobrancas({ ...c, valor: null }, [], HOJE)).toBeNull();
    expect(totalDasCobrancas({ ...c, periodicidade: "TRIMESTRAL", valor: 900.1 }, [], 0)).toBe(7200.8);
    expect(totalDasCobrancas({ ...c, dataFim: "2027-01-01", valor: 900 }, [], 0)).toBe(900);
  });
});
