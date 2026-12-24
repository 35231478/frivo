/** Relatório Situação dos contratos: a vigência de quem começa no dia 29, 30 ou 31 e termina num mês curto. */
import { describe, expect, it } from "vitest";
import { vigenciaDoContrato } from "@/lib/financeiro/situacao-contratos";

describe("vigência do contrato no fim do mês", () => {
  it.each([
    ["2026-08-31", "2027-02-27", "6 meses"], ["2026-11-30", "2027-02-27", "3 meses"], ["2027-08-31", "2028-02-28", "6 meses"],
    ["2027-01-31", "2027-04-29", "3 meses"], ["2027-01-31", "2028-01-30", "12 meses"], ["2028-02-29", "2029-02-27", "12 meses"],
    ["2027-01-01", "2027-12-31", "12 meses"], ["2027-01-15", "2027-02-13", "30 dias"], ["2027-01-31", "2027-02-26", "27 dias"],
  ])("%s a %s: %s", (inicio, termino, texto) => { expect(vigenciaDoContrato(inicio, termino)).toBe(texto); });
});
