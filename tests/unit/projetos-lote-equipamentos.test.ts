/** D-66 — colar coluna e TAG em sequência no cadastro em lote: as regras puras. Dados fictícios. */
import { describe, expect, it } from "vitest";
import { linhaVazia, MAX_LINHAS_LOTE, type LinhaEquipamento } from "@/lib/projetos/entrega";
import { colarNaGrade, podeSeguirTag, seguirTag, tagSeguinte, type CampoColavel } from "@/lib/projetos/lote-equipamentos";

const CAMPOS: { chave: CampoColavel; max: number }[] = [{ chave: "capacidade", max: 60 }, { chave: "numeroSerie", max: 8 }, { chave: "patrimonio", max: 80 }, { chave: "setor", max: 120 }];
const grade = (...itens: Partial<LinhaEquipamento>[]) => itens.map((x) => linhaVazia({ descricaoItem: "Evaporadora", ...x }));
const col = (l: readonly LinhaEquipamento[], c: CampoColavel) => l.map((x) => x[c]);

describe("colar da planilha", () => {
  it("uma coluna desce a partir da linha; as outras colunas não mudam", () => {
    const r = colarNaGrade(grade({}, { setor: "2º andar" }, {}), 1, "numeroSerie", "S-1\r\nS-2\r\n", CAMPOS)!;
    expect(col(r.linhas, "numeroSerie")).toEqual(["", "S-1", "S-2"]);
    expect(r.linhas[1].setor).toBe("2º andar");
    expect(r).toMatchObject({ preenchidas: 2, novas: 0, fora: 0 });
  });
  it("várias colunas seguem para a direita; célula vazia não apaga; o que passa da última coluna fica de fora; corta no tamanho do campo", () => {
    const r = colarNaGrade(grade({ patrimonio: "EV-1" }, {}), 0, "numeroSerie", "123456789\t\t1º andar\tx\nS-2\tEV-2\t2º andar", CAMPOS)!;
    expect(r.linhas.map((l) => [l.numeroSerie, l.patrimonio, l.setor])).toEqual([["12345678", "EV-1", "1º andar"], ["S-2", "EV-2", "2º andar"]]);
  });
  it("sobrando valor, a grade ganha linhas até o limite do lote", () => {
    const r = colarNaGrade(grade({}), 0, "numeroSerie", "A\nB\nC", CAMPOS)!;
    expect(col(r.linhas, "numeroSerie")).toEqual(["A", "B", "C"]);
    expect(r).toMatchObject({ novas: 2, fora: 0 });
    const cheio = colarNaGrade(grade({}), 0, "numeroSerie", Array.from({ length: 205 }, (_, i) => String(i)).join("\n"), CAMPOS)!;
    expect([cheio.linhas.length, cheio.fora]).toEqual([MAX_LINHAS_LOTE, 5]);
  });
  it("um valor só é a colagem comum do campo", () => {
    expect(colarNaGrade(grade({}), 0, "numeroSerie", "S-1\n", CAMPOS)).toBeNull();
  });
});

describe("TAG em sequência", () => {
  it.each([["EV-01", 1, "EV-02"], ["EV-3-09", 1, "EV-3-10"], ["EV-99", 2, "EV-101"], ["12A", 1, "13A"], ["EV", 1, null], ["", 1, null]])("%s + %i = %s", (t, n, r) => { expect(tagSeguinte(t, n)).toBe(r); });
  it("segue nas linhas do mesmo item até a primeira que já tem TAG: cada andar começa a sua", () => {
    const l = [...grade({ patrimonio: "EV-1-01" }, {}, {}, { patrimonio: "EV-2-01" }, {}), linhaVazia({ descricaoItem: "Condensadora" })];
    expect(col(seguirTag(l, 0), "patrimonio")).toEqual(["EV-1-01", "EV-1-02", "EV-1-03", "EV-2-01", "", ""]);
    expect(col(seguirTag(l, 3), "patrimonio")).toEqual(["EV-1-01", "", "", "EV-2-01", "EV-2-02", ""]);
    expect([0, 1, 2, 3, 4, 5].map((i) => podeSeguirTag(l, i))).toEqual([true, false, false, true, false, false]);
  });
});
