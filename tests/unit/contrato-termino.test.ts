import { describe, expect, it } from "vitest";
import { diasEntre, mesesInteirosEntre, progressoDaVigencia, textoRestante } from "@/lib/contratos/termino";

describe("Contratos item 4 — término e progresso da vigência (regra pura)", () => {
  it("meses inteiros: aniversário conta o mês, um dia antes não", () => {
    expect(mesesInteirosEntre("2026-01-15", "2026-03-15")).toBe(2);
    expect(mesesInteirosEntre("2026-01-15", "2026-03-14")).toBe(1);
    expect(mesesInteirosEntre("2026-12-15", "2027-12-15")).toBe(12);
    expect(mesesInteirosEntre("2026-03-15", "2026-01-15")).toBe(0);
    expect(diasEntre("2026-12-31", "2027-01-01")).toBe(1);
  });

  it("'Restam X meses', em dias abaixo de um mês; sem fim ou já passado: nada", () => {
    expect(textoRestante("2027-06-15", "2026-12-15")).toBe("Restam 6 meses");
    expect(textoRestante("2027-01-15", "2026-12-15")).toBe("Resta 1 mês");
    expect(textoRestante("2027-01-14", "2026-12-15")).toBe("Restam 30 dias");
    expect(textoRestante("2026-12-16", "2026-12-15")).toBe("Resta 1 dia");
    expect(textoRestante("2026-12-15", "2026-12-15")).toBe("Termina hoje");
    expect(textoRestante("2026-12-14", "2026-12-15")).toBeNull();
    expect(textoRestante(null, "2026-12-15")).toBeNull();
  });

  it("progresso: fração dos dias corridos, 0 antes do início, 100 do fim em diante, null sem fim", () => {
    // 2026 inteiro: 365 dias; 1º/jul é o dia 182
    expect(progressoDaVigencia("2026-01-01", "2026-12-31", "2026-07-01")).toEqual({ pct: 50, decorridos: 182, total: 365 });
    expect(progressoDaVigencia("2026-01-01", "2026-12-31", "2025-12-01")!.pct).toBe(0);
    expect(progressoDaVigencia("2026-01-01", "2026-12-31", "2027-03-01")!.pct).toBe(100);
    expect(progressoDaVigencia("2026-01-01", "2026-01-01", "2026-01-01")).toEqual({ pct: 100, decorridos: 1, total: 1 });
    expect(progressoDaVigencia("2026-01-01", null, "2026-07-01")).toBeNull();
    expect(progressoDaVigencia("2026-05-01", "2026-01-01", "2026-07-01")).toBeNull();
  });
});
