/**
 * Rateio (docs/contas-receber/proposta.md, 1.6): as regras puras de lib/financeiro/rateio.ts, que a tela e o servidor
 * usam. Casos em centavos: a soma fecha sempre, e os centavos que sobram vão para a primeira linha (como nas parcelas).
 */
import { describe, expect, it } from "vitest";
import {
  ajustarCentros, centroUnico, comCentroUnico, distribuirRateio, motivoRateioInvalido, normalizarRateio, percentualDoValor,
  principalDoRateio, rateioInicial, rotuloCategorias, somaValores, temRateio, valorDoPercentual, comPercentual, type LinhaRateio,
} from "@/lib/financeiro/rateio";

const L = (categoriaId: string, valor: number, centros: [string, number][] = []): LinhaRateio => ({
  categoriaId, valor, percentual: 0, centros: centros.map(([centroCustoId, v]) => ({ centroCustoId, valor: v, percentual: 0 })),
});
const valores = (ls: LinhaRateio[]) => ls.map((l) => l.valor);

describe("valor e % andam juntos", () => {
  it("1.200 + 650 de 1.850 = 64,8649 % + 35,1351 % (4 casas, o que o banco guarda)", () => {
    expect(percentualDoValor(1200, 1850)).toBe(64.8649);
    expect(percentualDoValor(650, 1850)).toBe(35.1351);
    expect(percentualDoValor(1850, 1850)).toBe(100);
    expect(percentualDoValor(10, 0)).toBe(0);
  });

  it("o % digitado vira valor arredondado no centavo", () => {
    expect(valorDoPercentual(64.86, 1850)).toBe(1199.91);
    expect(valorDoPercentual(35.14, 1850)).toBe(650.09);
    expect(valorDoPercentual(64.8649, 1850)).toBe(1200);
    expect(valorDoPercentual(33.3333, 100)).toBe(33.33);
    expect(valorDoPercentual(50, 0.01)).toBe(0.01); // meio centavo arredonda para cima
  });
});

describe("comPercentual: os percentuais que somam 100 % fecham com o valor", () => {
  const digitar = (total: number, pcts: number[]) =>
    pcts.reduce((ls, p, i) => comPercentual(ls, i, p, total), pcts.map(() => ({ valor: 0, percentual: 0 })));
  it("50 % e 50 % de valor ímpar: o centavo sai da primeira linha", () => {
    expect(digitar(300.01, [50, 50]).map((l) => l.valor)).toEqual([150, 150.01]);
  });
  it("três partes: o centavo que falta entra na primeira", () => {
    expect(digitar(100, [33.3333, 33.3333, 33.3334]).map((l) => l.valor)).toEqual([33.34, 33.33, 33.33]);
    expect(digitar(0.05, [50, 50]).map((l) => l.valor)).toEqual([0.02, 0.03]);
  });
  it("todo valor de 4 a 500 centavos fecha em 50/50, 60/40 e 25/25/50", () => {
    for (let c = 4; c <= 500; c++) for (const ps of [[50, 50], [60, 40], [25, 25, 50]]) {
      const ls = digitar(c / 100, ps);
      expect(somaValores(ls), `${c} centavos em ${ps.join("/")}`).toBe(c / 100);
    }
  });
  it("sem fechar 100 %, nada é ajustado: a diferença fica à vista", () => {
    expect(digitar(300.01, [50, 40]).map((l) => l.valor)).toEqual([150.01, 120]);
    expect(digitar(100, [33.33, 33.33, 33.33]).map((l) => l.valor)).toEqual([33.33, 33.33, 33.33]);
  });
  it("mudar o % de uma linha não mexe nas outras antes de fechar", () => {
    const l = digitar(300.01, [50, 50]);
    expect(comPercentual(l, 1, 40, 300.01).map((x) => x.valor)).toEqual([150, 120]);
  });
});

describe("motivoRateioInvalido", () => {
  const ok = [L("serv", 1200, [["manut", 1200]]), L("pecas", 650)];

  it("rateio certo: duas categorias que somam o valor da conta", () => {
    expect(motivoRateioInvalido(1850, ok)).toBeNull();
    expect(motivoRateioInvalido(1850, [L("a", 1199.99), L("b", 650.01)])).toBeNull();
  });

  it("no mínimo duas linhas: com uma só, desliga", () => {
    expect(motivoRateioInvalido(1850, [L("a", 1850)])).toMatch(/pelo menos 2 categorias.*desligue/);
    expect(motivoRateioInvalido(1850, [])).toMatch(/pelo menos 2/);
  });

  it("a soma tem que fechar no centavo", () => {
    expect(motivoRateioInvalido(1850, [L("a", 1200), L("b", 649.99)])).toMatch(/soma R\$\s?1\.849,99.*valor da conta \(R\$\s?1\.850,00\)/);
    expect(motivoRateioInvalido(1850, [L("a", 1200), L("b", 650.01)])).toMatch(/soma/);
  });

  it("categoria não repete, vazia não vale, valor > 0", () => {
    expect(motivoRateioInvalido(100, [L("a", 50), L("a", 50)])).toMatch(/linha 2 já está no rateio/);
    expect(motivoRateioInvalido(100, [L("a", 50), L("", 50)])).toMatch(/Escolha a categoria da linha 2/);
    expect(motivoRateioInvalido(100, [L("a", 100), L("b", 0)])).toMatch(/linha 2 .*maior que zero/);
    expect(motivoRateioInvalido(100, [L("a", 100.01), L("b", -0.01)])).toMatch(/linha 2 .*maior que zero/);
  });

  it("centros: distintos, cada um > 0 e somando o valor da linha", () => {
    expect(motivoRateioInvalido(100, [L("a", 60, [["c1", 30], ["c2", 30]]), L("b", 40)])).toBeNull();
    expect(motivoRateioInvalido(100, [L("a", 60, [["c1", 30], ["c1", 30]]), L("b", 40)])).toMatch(/O centro de custo da linha 1 se repete/);
    expect(motivoRateioInvalido(100, [L("a", 60, [["c1", 60], ["c2", 0]]), L("b", 40)])).toMatch(/centro de custo da linha 1 precisa ter valor maior que zero/);
    expect(motivoRateioInvalido(100, [L("a", 60), L("b", 40, [["c1", 30], ["c2", 9.99]])])).toMatch(/linha 2 somam R\$\s?39,99.*R\$\s?40,00/);
    expect(motivoRateioInvalido(100, [L("a", 60, [["", 60]]), L("b", 40)])).toMatch(/Escolha o centro de custo da linha 1/);
  });
});

describe("distribuirRateio: proporcional, centavos na primeira linha", () => {
  it("R$ 1.000 (600 / 400) nas parcelas 333,34 + 333,33 + 333,33", () => {
    const r = [L("a", 600), L("b", 400)];
    expect(valores(distribuirRateio(r, 333.34))).toEqual([200.01, 133.33]);
    expect(valores(distribuirRateio(r, 333.33))).toEqual([200, 133.33]);
    for (const p of [333.34, 333.33]) expect(somaValores(distribuirRateio(r, p))).toBe(p);
    expect(distribuirRateio(r, 333.34).map((l) => l.percentual)).toEqual([60.0018, 39.9982]);
  });

  it("R$ 100 em três linhas iguais: 33,34 + 33,33 + 33,33", () => {
    expect(valores(distribuirRateio([L("a", 1), L("b", 1), L("c", 1)], 100))).toEqual([33.34, 33.33, 33.33]);
  });

  it("o centavo que sobra vai para a PRIMEIRA linha, mesmo que não seja a maior; com mais de um, cada linha recebe até um", () => {
    expect(valores(distribuirRateio([L("a", 0.01), L("b", 0.01), L("c", 0.01)], 0.05))).toEqual([0.02, 0.02, 0.01]);
    expect(valores(distribuirRateio([L("a", 100), L("b", 200)], 0.02))).toEqual([0.01, 0.01]);
  });

  it("o caso da proposta: 1.200 / 650 levado para 925 (metade)", () => {
    const r = distribuirRateio([L("serv", 1200, [["manut", 800], ["obra", 400]]), L("pecas", 650)], 925);
    expect(valores(r)).toEqual([600, 325]);
    expect(r[0].centros.map((c) => c.valor)).toEqual([400, 200]);
    expect(r[0].centros.map((c) => c.percentual)).toEqual([66.6667, 33.3333]);
    expect(motivoRateioInvalido(925, r)).toBeNull();
  });

  it("os centros acompanham a linha: soma sempre o valor da linha, centavos no primeiro centro", () => {
    for (const total of [0.07, 1, 99.99, 333.33, 1234.57, 100000]) {
      const r = distribuirRateio([L("a", 1, [["c1", 1], ["c2", 1], ["c3", 1]]), L("b", 2, [["c1", 1]]), L("c", 3)], total);
      expect(somaValores(r)).toBe(total);
      for (const l of r) if (l.centros.length) expect(somaValores(l.centros)).toBe(l.valor);
    }
    const r = distribuirRateio([L("a", 1, [["c1", 1], ["c2", 1], ["c3", 1]]), L("b", 2)], 3);
    expect(r[0].centros.map((c) => c.valor)).toEqual([0.34, 0.33, 0.33]);
  });

  it("ajustarCentros: o centro único fica com o valor todo da linha", () => {
    expect(ajustarCentros({ ...L("a", 77.7, [["c1", 10]]) }).centros).toEqual([{ centroCustoId: "c1", valor: 77.7, percentual: 100 }]);
  });
});

describe("principalDoRateio: a maior linha (no empate, a primeira)", () => {
  it("categoria e centro da maior linha; o centro é o maior da linha", () => {
    expect(principalDoRateio([L("a", 650), L("b", 1200, [["c1", 200], ["c2", 1000]])])).toEqual({ categoriaId: "b", centroCustoId: "c2" });
    expect(principalDoRateio([L("a", 500, [["c1", 250], ["c2", 250]]), L("b", 500, [["c3", 500]])])).toEqual({ categoriaId: "a", centroCustoId: "c1" });
    expect(principalDoRateio([L("a", 1), L("b", 1)])).toEqual({ categoriaId: "a", centroCustoId: null });
    expect(principalDoRateio([])).toEqual({ categoriaId: null, centroCustoId: null });
  });
});

describe("ajudantes da tela", () => {
  it("rótulos, temRateio, linha inicial e centro único", () => {
    expect(rotuloCategorias(2)).toBe("2 categorias");
    expect(rotuloCategorias(1)).toBe("1 categoria");
    expect(temRateio([1, 2])).toBe(true);
    expect(temRateio([1])).toBe(false);
    expect(temRateio(null)).toBe(false);
    const ini = rateioInicial(1850, "serv", "manut");
    expect(ini).toHaveLength(2);
    expect(ini[0]).toEqual({ categoriaId: "serv", valor: 1850, percentual: 100, centros: [{ centroCustoId: "manut", valor: 1850, percentual: 100 }] });
    expect(ini[1]).toEqual({ categoriaId: "", valor: 0, percentual: 0, centros: [] });
    expect(rateioInicial(0, null, null)[0]).toEqual({ categoriaId: "", valor: 0, percentual: 0, centros: [] });
    expect(centroUnico(ini[0])).toBe("manut");
    expect(centroUnico(comCentroUnico(ini[0], null))).toBeNull();
  });

  it("normalizarRateio recalcula os % pelos valores (o que se grava)", () => {
    const n = normalizarRateio([L("a", 1200, [["c1", 300], ["c2", 900]]), L("b", 650)], 1850);
    expect(n.map((l) => l.percentual)).toEqual([64.8649, 35.1351]);
    expect(n[0].centros.map((c) => c.percentual)).toEqual([25, 75]);
  });
});
