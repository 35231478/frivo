/**
 * VF-25: o rateio dividido entre parcelas fecha nas duas direções. Cada parcela soma o valor dela, e a soma das
 * parcelas, por categoria e por centro de custo, é o rateio do lançamento. Antes, cada parcela jogava a sobra de
 * centavos na primeira linha, e a soma por categoria se afastava do rateio (R$ 1.000 em 7x com 333,33 / 333,33 / 333,34
 * virava 333,42 / 333,29 / 333,29).
 */
import { describe, expect, it } from "vitest";
import { dividirEmParcelas } from "@/lib/financeiro/parcelas";
import { motivoRateioInvalido, rateioPorParcela, repartirEntreParcelas, type LinhaRateio } from "@/lib/financeiro/rateio";
import { rateioDasParcelas } from "@/lib/financeiro/rateio-pagar-server";

const c = (v: number) => Math.round(v * 100);
const linhas = (vals: number[]): LinhaRateio[] => vals.map((v, i) => ({ categoriaId: `c${i}`, valor: v, percentual: 0, centros: [] }));
const parcelas = (total: number, n: number) => dividirEmParcelas(total, n, "2027-01-10").map((p) => p.valor);
const somaColuna = (m: number[][], i: number) => m.reduce((s, linha) => s + c(linha[i]), 0);

describe("repartirEntreParcelas", () => {
  const casos: [number, number, number[]][] = [
    [1000, 3, [600, 400]], [1000, 7, [333.33, 333.33, 333.34]], [100, 3, [33.33, 33.33, 33.34]],
    [999.99, 4, [700, 299.99]], [10, 3, [5, 5]], [12345.67, 48, [10000, 2000, 345.67]], [50_000_000, 12, [30_000_000, 20_000_000]],
  ];
  it.each(casos)("R$ %s em %sx com %j: cada parcela e cada coluna fecham", (total, n, vals) => {
    const ps = parcelas(total, n);
    const m = repartirEntreParcelas(vals, ps);
    m.forEach((linha, k) => expect(linha.reduce((s, v) => s + c(v), 0)).toBe(c(ps[k])));
    vals.forEach((v, i) => expect(somaColuna(m, i)).toBe(c(v)));
    m.flat().forEach((v) => expect(v).toBeGreaterThanOrEqual(0));
  });

  it("fica perto da proporção em cada parcela (no máximo 1 centavo de diferença)", () => {
    const vals = [333.33, 333.33, 333.34];
    const ps = parcelas(1000, 7);
    repartirEntreParcelas(vals, ps).forEach((linha, k) =>
      linha.forEach((v, i) => expect(Math.abs(c(v) - (c(vals[i]) * c(ps[k])) / 100000)).toBeLessThan(1.0001)));
  });

  it("valores aleatórios: as duas somas fecham sempre", () => {
    let semente = 7;
    const rnd = () => { semente = (semente * 48271) % 2147483647; return semente / 2147483647; };
    for (let t = 0; t < 300; t++) {
      const qtdLinhas = 2 + Math.floor(rnd() * 5);
      const vals = Array.from({ length: qtdLinhas }, () => (1 + Math.floor(rnd() * 500000)) / 100);
      const total = vals.reduce((s, v) => s + c(v), 0) / 100;
      const ps = parcelas(total, 2 + Math.floor(rnd() * 20));
      const m = repartirEntreParcelas(vals, ps);
      m.forEach((linha, k) => expect(linha.reduce((s, v) => s + c(v), 0)).toBe(c(ps[k])));
      vals.forEach((v, i) => expect(somaColuna(m, i)).toBe(c(v)));
    }
  });
});

describe("rateioPorParcela", () => {
  it("as categorias e os centros de custo somados nas parcelas são os do lançamento", () => {
    const base: LinhaRateio[] = [
      { categoriaId: "prod", valor: 600, percentual: 60, centros: [{ centroCustoId: "obra", valor: 400, percentual: 0 }, { centroCustoId: "ev", valor: 200, percentual: 0 }] },
      { categoriaId: "serv", valor: 400, percentual: 40, centros: [] },
    ];
    const ps = parcelas(1000, 7);
    const r = rateioPorParcela(base, ps);
    r.forEach((ls, k) => expect(motivoRateioInvalido(ps[k], ls)).toBeNull());
    expect(r.reduce((s, ls) => s + c(ls[0].valor), 0)).toBe(60000);
    expect(r.reduce((s, ls) => s + c(ls[1].valor), 0)).toBe(40000);
    expect(r.reduce((s, ls) => s + c(ls[0].centros[0].valor), 0)).toBe(40000);
    expect(r.reduce((s, ls) => s + c(ls[0].centros[1].valor), 0)).toBe(20000);
    expect(r.every((ls) => ls[1].centros.length === 0)).toBe(true);
  });

  it("o contas a pagar usa a mesma divisão e recusa a parcela pequena demais", () => {
    const r = rateioDasParcelas(linhas([333.33, 333.33, 333.34]), parcelas(1000, 7));
    expect("porParcela" in r && [0, 1, 2].map((i) => r.porParcela.reduce((s, ls) => s + c(ls[i].valor), 0))).toEqual([33333, 33333, 33334]);
    expect(rateioDasParcelas(linhas([0.02, 0.01]), [0.02, 0.01])).toEqual({ erro: expect.stringContaining("Parcela 2") });
  });
});
