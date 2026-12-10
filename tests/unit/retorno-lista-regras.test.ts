/**
 * Retorno programado (PR 4 de 4): as regras puras da lista "Retornos previstos" (filtro, ordem, selo e meses).
 */
import { describe, expect, it } from "vitest";
import {
  FILTROS_RETORNOS, LABEL_FILTRO_RETORNOS, SITUACOES_DO_FILTRO, agruparPorMes, lerFiltroRetornos, ordemDoFiltro, seloDoRetorno,
} from "@/lib/retornos/regras";

describe("Retornos previstos: filtro de situação", () => {
  it("o padrão de fábrica é A confirmar; valor estranho também cai nele", () => {
    expect(lerFiltroRetornos(undefined)).toBe("aConfirmar");
    expect(lerFiltroRetornos("qualquer")).toBe("aConfirmar");
    expect(lerFiltroRetornos("desistiu")).toBe("desistiu");
  });

  it("cada filtro tem rótulo, as suas situações e a ordem", () => {
    for (const f of FILTROS_RETORNOS) expect(LABEL_FILTRO_RETORNOS[f]).toBeTruthy();
    expect(SITUACOES_DO_FILTRO.aConfirmar).toEqual(["PREVISTO", "ADIADO"]);
    expect(SITUACOES_DO_FILTRO.todos).toBeNull();
    expect(ordemDoFiltro("aConfirmar")).toBe("asc");
    expect(ordemDoFiltro("adiados")).toBe("asc");
    expect(ordemDoFiltro("confirmados")).toBe("desc");
    expect(ordemDoFiltro("desistiu")).toBe("desc");
    expect(ordemDoFiltro("todos")).toBe("asc");
  });
});

describe("Retornos previstos: selo da linha", () => {
  const hoje = "2026-12-09";
  it("em aberto dentro dos dias de aviso ou atrasado: A confirmar", () => {
    expect(seloDoRetorno({ situacao: "PREVISTO", dataPrevista: "2027-01-08", dataOriginal: null }, hoje, 30)).toEqual({ texto: "A confirmar", tom: "atencao", aConfirmar: true });
    expect(seloDoRetorno({ situacao: "ADIADO", dataPrevista: "2026-12-01", dataOriginal: "2026-11-01" }, hoje, 30).aConfirmar).toBe(true);
  });

  it("fora do aviso: Previsto, ou Adiado de dd/mm com a primeira data", () => {
    expect(seloDoRetorno({ situacao: "PREVISTO", dataPrevista: "2027-01-09", dataOriginal: null }, hoje, 30)).toEqual({ texto: "Previsto", tom: "previsto", aConfirmar: false });
    expect(seloDoRetorno({ situacao: "ADIADO", dataPrevista: "2027-03-01", dataOriginal: "2027-01-15" }, hoje, 30).texto).toBe("Adiado de 15/01");
    expect(seloDoRetorno({ situacao: "ADIADO", dataPrevista: "2027-03-01", dataOriginal: null }, hoje, 30).texto).toBe("Adiado");
  });

  it("os dias de aviso da empresa mudam o selo; fechado mostra a situação", () => {
    expect(seloDoRetorno({ situacao: "PREVISTO", dataPrevista: "2027-01-20", dataOriginal: null }, hoje, 60).aConfirmar).toBe(true);
    expect(seloDoRetorno({ situacao: "CONFIRMADO", dataPrevista: "2026-12-10", dataOriginal: null }, hoje, 30)).toEqual({ texto: "Confirmado", tom: "ok", aConfirmar: false });
    expect(seloDoRetorno({ situacao: "DESISTIU", dataPrevista: "2026-12-10", dataOriginal: null }, hoje, 30).texto).toBe("Desistiu");
  });
});

describe("Retornos previstos: agrupar por mês", () => {
  it("junta as linhas do mesmo mês na ordem em que vieram, com a quantidade e o valor somado", () => {
    const g = agruparPorMes([
      { id: "a", dataPrevista: "2027-01-08", valorEstimado: 380.1 },
      { id: "b", dataPrevista: "2027-01-22", valorEstimado: null },
      { id: "c", dataPrevista: "2027-01-29", valorEstimado: 0.2 },
      { id: "d", dataPrevista: "2027-02-03", valorEstimado: 620 },
    ]);
    expect(g.map((m) => [m.mes, m.quantidade, m.valor, m.linhas.map((l) => l.id)])).toEqual([
      ["2027-01", 3, 380.3, ["a", "b", "c"]],
      ["2027-02", 1, 620, ["d"]],
    ]);
    expect(agruparPorMes([])).toEqual([]);
  });

  it("na ordem do mais novo primeiro os meses também descem", () => {
    const g = agruparPorMes([{ dataPrevista: "2027-02-01", valorEstimado: 1 }, { dataPrevista: "2027-01-31", valorEstimado: 2 }]);
    expect(g.map((m) => m.mes)).toEqual(["2027-02", "2027-01"]);
  });
});
