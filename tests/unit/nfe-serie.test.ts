/**
 * NF-e de produto (PR2) — a parte pura da série e numeração e a permissão "Emitir NF-e":
 *  - só a homologação emite; o número e a série no formato do DANFE; qual série a emissão usa;
 *  - "Emitir NF-e" é ação própria do Financeiro, do módulo fiscal da loja; o administrador e o perfil Financeiro
 *    novo nascem com ela; o Fiscal (configurar) não a concede.
 */
import { describe, expect, it } from "vitest";
import {
  AMBIENTE_NFE_LIBERADO, SERIE_MAXIMA, ambienteNfeLiberado, formatarNumeroNfe, formatarSerieNfe, serieDaEmissao, serieNumera,
} from "@/lib/nfe/serie-nfe";
import { ACOES_LABEL, MODULOS, PRESETS, montarPermissoes, pode, permissoesTotais } from "@/lib/permissoes";
import { moduloDaPermissao } from "@/lib/modulos/catalogo";

describe("série e numeração (puro)", () => {
  it("só a homologação está liberada", () => {
    expect(AMBIENTE_NFE_LIBERADO).toBe("HOMOLOGACAO");
    expect(ambienteNfeLiberado("HOMOLOGACAO")).toBe(true);
    for (const a of ["PRODUCAO", "", null, undefined, "homologacao"]) expect(ambienteNfeLiberado(a as any), String(a)).toBe(false);
    expect(SERIE_MAXIMA).toBe(889);
  });

  it("número e série como no DANFE", () => {
    expect(formatarNumeroNfe(1)).toBe("000.000.001");
    expect(formatarNumeroNfe(1234)).toBe("000.001.234");
    expect(formatarNumeroNfe(999_999_999)).toBe("999.999.999");
    expect(formatarSerieNfe(1)).toBe("001");
    expect(formatarSerieNfe(0)).toBe("000");
  });

  it("a série da emissão: a escolhida (ativa, de homologação) ou a padrão ativa", () => {
    const series = [
      { id: "a", serie: 1, ativo: true, ambiente: "HOMOLOGACAO", padrao: false },
      { id: "b", serie: 2, ativo: true, ambiente: "HOMOLOGACAO", padrao: true },
      { id: "c", serie: 3, ativo: false, ambiente: "HOMOLOGACAO", padrao: false },
      { id: "d", serie: 1, ativo: true, ambiente: "PRODUCAO", padrao: true },
    ];
    expect(serieDaEmissao(series)).toMatchObject({ ok: true, serie: { id: "b" } });
    expect(serieDaEmissao(series, "a")).toMatchObject({ ok: true, serie: { id: "a" } });
    expect(serieDaEmissao(series, "c")).toEqual({ ok: false, motivo: "Esta série está inativa. Ative ou escolha outra." });
    expect(serieDaEmissao(series, "d")).toEqual({ ok: false, motivo: "A NF-e de produto ainda está em teste: só a homologação está liberada." });
    expect(serieDaEmissao(series, "x")).toEqual({ ok: false, motivo: "Série não encontrada." });
    // sem padrão ativa de homologação (a de produção não serve)
    expect(serieDaEmissao(series.filter((s) => s.id !== "b"))).toEqual({ ok: false, motivo: "Nenhuma série padrão ativa. Marque uma em Série e numeração." });
    expect(serieNumera({ ativo: true, ambiente: "HOMOLOGACAO" })).toEqual({ ok: true });
  });
});

describe("permissão Emitir NF-e", () => {
  it("é ação própria do Financeiro, do módulo fiscal da loja", () => {
    expect(ACOES_LABEL.emitirNfe).toBe("Emitir NF-e");
    expect(MODULOS.find((m) => m.id === "financeiro")!.acoes).toContain("emitirNfe");
    expect(moduloDaPermissao("financeiro", "emitirNfe")).toBe("fiscal");
  });

  it("o administrador e o Financeiro novo têm; o Fiscal (configurar) não concede; o Administrativo não tem", () => {
    expect(permissoesTotais().financeiro.emitirNfe).toBe(true);
    expect(PRESETS.FINANCEIRO.financeiro.emitirNfe).toBe(true);
    expect(PRESETS.ADMINISTRATIVO.financeiro?.emitirNfe ?? false).toBe(false);
    const soFiscal = montarPermissoes({ financeiro: ["visualizar", "fiscal"] });
    expect(pode(soFiscal, "financeiro", "fiscal")).toBe(true);
    expect(pode(soFiscal, "financeiro", "emitirNfe")).toBe(false);
  });
});
