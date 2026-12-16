/** Multa e juros do boleto: o padrão da empresa e quem pode mudar na emissão (lib/financeiro/boleto-encargos). */
import { describe, expect, it } from "vitest";
import { ENCARGOS_FABRICA, encargosDaEmissao, textoEncargos } from "@/lib/financeiro/boleto-encargos";
import { ACOES_LABEL, MODULOS, permissoesTotais } from "@/lib/permissoes";

const PADRAO = { multaPercentual: 2, jurosPercentualMes: 1 };

describe("encargos do boleto", () => {
  it("padrão de fábrica: 2% de multa e 1% de juros ao mês", () => {
    expect(ENCARGOS_FABRICA).toEqual(PADRAO);
    expect(textoEncargos(PADRAO)).toBe("Multa de 2% e juros de 1% ao mês");
    expect(textoEncargos({ multaPercentual: 2.5, jurosPercentualMes: 0 })).toBe("Multa de 2,5% e sem juros");
    expect(textoEncargos({ multaPercentual: 0, jurosPercentualMes: 0.33 })).toBe("Sem multa e juros de 0,33% ao mês");
  });

  it("sem valores na emissão: o padrão da empresa, com ou sem permissão", () => {
    expect(encargosDaEmissao({ multaPercentual: 3, jurosPercentualMes: 0.5 }, {}, false)).toEqual({ ok: true, encargos: { multaPercentual: 3, jurosPercentualMes: 0.5 } });
    // os mesmos valores do padrão também passam sem permissão (a tela antiga mandava 2 e 1 sempre)
    expect(encargosDaEmissao(PADRAO, { multaPercentual: 2, jurosPercentualMes: 1.0 }, false).ok).toBe(true);
  });

  it("valor diferente do padrão: só com permissão", () => {
    const r = encargosDaEmissao(PADRAO, { multaPercentual: 0 }, false);
    expect(r).toMatchObject({ ok: false, status: 403 });
    expect(!r.ok && r.erro).toBe("Sem permissão para mudar a multa e os juros. O padrão da empresa é: multa de 2% e juros de 1% ao mês.");
    expect(encargosDaEmissao(PADRAO, { multaPercentual: 0, jurosPercentualMes: 0.5 }, true)).toEqual({ ok: true, encargos: { multaPercentual: 0, jurosPercentualMes: 0.5 } });
  });

  it("fora de 0 a 10%: recusa, mesmo com permissão", () => {
    for (const v of [-1, 10.01, 20, Number.NaN]) expect(encargosDaEmissao(PADRAO, { multaPercentual: v }, true)).toMatchObject({ ok: false, status: 400 });
    expect(encargosDaEmissao(PADRAO, { jurosPercentualMes: 10 }, true).ok).toBe(true);
  });

  it("a permissão existe no Financeiro, com nome para a tela de perfis", () => {
    expect(MODULOS.find((m) => m.id === "financeiro")!.acoes).toContain("encargosBoleto");
    expect(ACOES_LABEL.encargosBoleto).toBe("Mudar multa e juros do boleto");
    expect(permissoesTotais().financeiro.encargosBoleto).toBe(true);
  });
});
