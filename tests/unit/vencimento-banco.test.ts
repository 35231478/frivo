/** O vencimento em fim de semana ou feriado: até quando o boleto sai sem juros (lib/financeiro/vencimento-banco) */
import { describe, expect, it } from "vitest";
import { avisoVencimentoSemBanco as aviso, textoSemJuros, ultimoDiaSemJuros } from "@/lib/financeiro/vencimento-banco";

describe("vencimento sem banco aberto", () => {
  it("dia útil não avisa; vazio e data torta também não", () => {
    for (const d of ["2026-11-10", "", null, undefined, "2026-13-40", "10/11/2026"]) expect(aviso(d), String(d)).toBeNull();
  });
  it("feriado, sábado e domingo: o dia útil seguinte", () => {
    expect(aviso("2026-11-02")).toBe("Feriado: Finados. Boleto sem juros até terça, 03/11.");
    expect(aviso("2026-11-14")).toBe("Sábado. Boleto sem juros até segunda, 16/11.");
    // Domingo que também é feriado: vale o nome do feriado
    expect(aviso("2026-11-15")).toBe("Feriado: Proclamação da República. Boleto sem juros até segunda, 16/11.");
    // Sexta feriado emenda com o fim de semana
    expect(aviso("2026-11-20")).toBe("Feriado: Consciência Negra. Boleto sem juros até segunda, 23/11.");
    expect(aviso("2026-12-25")).toBe("Feriado: Natal. Boleto sem juros até segunda, 28/12.");
  });
  it("Carnaval e Corpus Christi: o banco não abre", () => {
    expect(aviso("2026-02-16")).toBe("Feriado: Carnaval. Boleto sem juros até quarta, 18/02.");
    expect(ultimoDiaSemJuros("2026-02-14")).toBe("2026-02-18");
    expect(aviso("2026-06-04")).toBe("Feriado: Corpus Christi. Boleto sem juros até sexta, 05/06.");
    expect(ultimoDiaSemJuros("2027-02-08")).toBe("2027-02-10");
  });
  it("sem juros hoje: só depois do vencimento e até o dia útil seguinte", () => {
    expect(["2026-11-14", "2026-11-15", "2026-11-16", "2026-11-17"].map((hoje) => textoSemJuros("2026-11-14", hoje))).toEqual([null, "sem juros até segunda", "sem juros até hoje", null]);
    expect(textoSemJuros("2026-11-10", "2026-11-11")).toBeNull();
    expect(textoSemJuros(null, "2026-11-11")).toBeNull();
  });
});
