/** O CSV dos relatórios arredonda como a tela: o meio centavo sobe, sem milhar e sem "-0,00" */
import { describe, expect, it } from "vitest";
import { linhasDoCsv, type RelatorioTabela } from "@/lib/relatorios/tabela";
import { valorSemMoeda } from "@/lib/orcamentos/proposta";

const csv = (valores: number[], tipo: "valor" | "percentual" | "numero") => {
  const r: RelatorioTabela = { titulo: "T", filtros: [], arquivo: "t", secoes: [{ titulo: "S", colunas: [{ titulo: "Item" }, { titulo: "V", tipo }], linhas: valores.map((v) => ({ celulas: ["x", v] })) }] };
  return linhasDoCsv(r).slice(1).map((l) => l[1]);
};

describe("CSV com o arredondamento da tela", () => {
  it("o meio centavo sobe, como na tela, na planilha e no PDF", () => {
    expect(csv([43.595, 1.005, -43.595, 1234.5, 0], "valor")).toEqual(["43,60", "1,01", "-43,60", "1234,50", "0,00"]);
    expect(csv([1.15, 12.25, -0.35], "percentual")).toEqual(["1,2", "12,3", "-0,4"]);
  });

  it("o zero sai sem sinal", () => {
    expect(csv([-0.001, -0], "valor")).toEqual(["0,00", "0,00"]);
  });

  it("o número comum continua como está, sem arredondar", () => {
    expect(csv([33.333, 1500], "numero")).toEqual(["33,333", "1500"]);
  });

  it("todo valor com até quatro casas sai igual à tela", () => {
    const vs = Array.from({ length: 20_000 }, (_, i) => ((i * 7919) % 99_999_999) / 10_000);
    expect(csv(vs, "valor")).toEqual(vs.map((v) => valorSemMoeda(v).replace(/\./g, "")));
  });
});
