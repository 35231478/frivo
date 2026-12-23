/** Alterar e excluir categoria: o rateio com a categoria trocada (lib/financeiro/rateio.ts › trocarCategoriaNoRateio). */
import { describe, expect, it } from "vitest";
import { motivoRateioInvalido, trocarCategoriaNoRateio, type LinhaRateio } from "@/lib/financeiro/rateio";

const l = (categoriaId: string, valor: number, percentual: number, centros: [string, number, number][] = []): LinhaRateio =>
  ({ categoriaId, valor, percentual, centros: centros.map(([centroCustoId, v, p]) => ({ centroCustoId, valor: v, percentual: p })) });

describe("trocarCategoriaNoRateio", () => {
  it("troca a categoria da linha e não mexe no resto", () => {
    const linhas = [l("a", 60, 60, [["x", 60, 100]]), l("b", 40, 40)];
    expect(trocarCategoriaNoRateio(linhas, "a", "n")).toEqual([l("n", 60, 60, [["x", 60, 100]]), l("b", 40, 40)]);
    expect(trocarCategoriaNoRateio(linhas, "z", "n")).toEqual(linhas);
  });

  it("a nova já está no rateio: uma linha só, com valores e centros somados, e o total continua fechando", () => {
    const r = trocarCategoriaNoRateio([l("a", 30.1, 30.1, [["x", 30.1, 100]]), l("n", 49.9, 49.9, [["x", 9.9, 19.8397], ["y", 40, 80.1603]]), l("b", 20, 20)], "a", "n")!;
    expect(r.map((x) => [x.categoriaId, x.valor, x.percentual])).toEqual([["n", 80, 80], ["b", 20, 20]]);
    expect(r[0].centros).toEqual([{ centroCustoId: "x", valor: 40, percentual: 50 }, { centroCustoId: "y", valor: 40, percentual: 50 }]);
    expect(motivoRateioInvalido(100, r)).toBeNull();
  });

  it("só as duas categorias: sobra uma linha (a conta deixa de ter rateio)", () => {
    expect(trocarCategoriaNoRateio([l("a", 60, 60), l("n", 40, 40)], "a", "n")).toEqual([l("n", 100, 100)]);
  });

  it("não junta quando a divisão por centro se perderia", () => {
    expect(trocarCategoriaNoRateio([l("a", 60, 60, [["x", 60, 100]]), l("n", 40, 40), l("b", 10, 10)], "a", "n")).toBeNull();
    expect(trocarCategoriaNoRateio([l("a", 60, 60, [["x", 60, 100]]), l("n", 40, 40, [["y", 40, 100]])], "a", "n")).toBeNull();
  });

  it("a regra que se repete guarda só o %: o peso do centro vem do % da linha", () => {
    const so = (categoriaId: string, percentual: number, centros: [string, number][]) =>
      ({ categoriaId, percentual, centros: centros.map(([centroCustoId, p]) => ({ centroCustoId, percentual: p })) }) as unknown as LinhaRateio;
    const r = trocarCategoriaNoRateio([so("a", 30, [["x", 100]]), so("n", 30, [["y", 100]]), so("b", 40, [])], "a", "n")!;
    expect(r[0].percentual).toBe(60);
    expect(r[0].centros.map((c) => [c.centroCustoId, c.percentual])).toEqual([["x", 50], ["y", 50]]);
  });
});
