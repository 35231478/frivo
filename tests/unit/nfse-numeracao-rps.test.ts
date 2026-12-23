/** Série e numeração do RPS/DPS (prova das funções, linha 129): a leitura do emissor e a conferência do que foi digitado */
import { describe, expect, it } from "vitest";
import { erroNumeracaoRps, lerNumeracaoRps } from "@/lib/nfse/numeracao-rps";

const empresa = (rps: unknown) => ({ nfse: { config: { rps } } });

describe("lerNumeracaoRps", () => {
  it("lê as séries do emissor, com a marcada para o Nacional", () => {
    expect(lerNumeracaoRps(empresa({ numeracao: [{ serie: "RPS", numero: 41 }, { serie: 900, numero: "7", nacional: true }], numeracaoAutomatica: true }))).toEqual({
      series: [{ serie: "RPS", numero: 41, nacional: false }, { serie: "900", numero: 7, nacional: true }], automatica: true,
    });
  });
  it("fora do formato conta como sem série", () => {
    for (const x of [null, {}, empresa(null), empresa({ numeracao: "x" }), empresa({ numeracao: [null, { serie: "", numero: 1 }, { serie: "1", numero: "a" }] })]) {
      expect(lerNumeracaoRps(x as Record<string, unknown> | null).series).toEqual([]);
    }
    expect(lerNumeracaoRps(empresa({ numeracaoAutomatica: false })).automatica).toBe(false);
  });
});

describe("erroNumeracaoRps", () => {
  it("Padrão Nacional: série só com número, de 1 a 49999", () => {
    expect(erroNumeracaoRps({ serie: "1", numero: 1 }, true)).toBeNull();
    expect(erroNumeracaoRps({ serie: "49999", numero: 1 }, true)).toBeNull();
    for (const serie of ["0", "50000", "RPS", "-", "1.5"]) expect(erroNumeracaoRps({ serie, numero: 1 }, true)?.campo, serie).toBe("serie");
  });
  it("prefeitura: até 5 letras ou números, ou sem série", () => {
    for (const serie of ["RPS", "A1", "-", "00001"]) expect(erroNumeracaoRps({ serie, numero: 1 }, false), serie).toBeNull();
    for (const serie of ["", "  ", "ABCDEF", "a b"]) expect(erroNumeracaoRps({ serie, numero: 1 }, false)?.campo, serie).toBe("serie");
  });
  it("o próximo número é inteiro, de 1 a 999.999.999", () => {
    for (const numero of [0, -1, 1.5, NaN, 1_000_000_000]) expect(erroNumeracaoRps({ serie: "1", numero }, true)?.campo).toBe("numero");
  });
});
