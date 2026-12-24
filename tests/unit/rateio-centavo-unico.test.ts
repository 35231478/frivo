/**
 * A regra única da divisão pelo rateio (lib/financeiro/rateio.ts › repartirCentavos): com qualquer rateio e qualquer
 * sequência de baixas, as partes das baixas e do que falta somam, em cada categoria e centro, o rateio da conta.
 */
import { describe, expect, it } from "vitest";
import { dividirPeloRateio } from "@/lib/financeiro/dre-centros";
import { parteDaContaPagar, parteDaContaReceber, parteFiltrada } from "@/lib/financeiro/rateio-parte";
import { distribuirRateio, pedacoDoRateio, repartirCentavos, type LinhaRateio } from "@/lib/financeiro/rateio";

/** Sorteio com semente: a combinação que falhar se repete */
function sorteador(semente: number) {
  let s = semente >>> 0;
  const r = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
  return (de: number, ate: number) => de + Math.floor(r() * (ate - de + 1));
}
const cent = (v: unknown) => Math.round(Number(v) * 100);
const soma = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0);

/** `total` centavos em `n` pedaços, todos com 1 centavo ou mais */
function pedacos(sorte: (a: number, b: number) => number, total: number, n: number): number[] {
  const cortes = new Set<number>();
  while (cortes.size < Math.min(n, total) - 1) cortes.add(sorte(1, total - 1));
  const c = [0, ...[...cortes].sort((a, b) => a - b), total];
  return c.slice(1).map((v, i) => v - c[i]);
}
function rateioSorteado(sorte: (a: number, b: number) => number, total: number): LinhaRateio[] {
  return pedacos(sorte, total, sorte(2, 6)).map((v, i) => ({
    categoriaId: `cat${i}`, valor: v / 100, percentual: 0,
    centros: sorte(0, 2) ? pedacos(sorte, v, sorte(1, 4)).map((x, k) => ({ centroCustoId: `cc${k}`, valor: x / 100, percentual: 0 })) : [],
  }));
}

describe("repartirCentavos", () => {
  it("o centavo que sobra fica no primeiro: 100,00 em três partes iguais, 333,34 em 60 % e 40 %", () => {
    expect(repartirCentavos([1, 1, 1], 10_000)).toEqual([3334, 3333, 3333]);
    expect(repartirCentavos([60, 40], 33_334)).toEqual([20_001, 13_333]);
    expect(repartirCentavos([0, 1, 1], 3)).toEqual([0, 2, 1]);
    expect(repartirCentavos([5, 5], 0)).toEqual([0, 0]);
  });
  it("a primeira linha de 0,01 não junta a sobra das outras: cada parte fica dentro do valor dela", () => {
    const pesos = [1, ...Array.from({ length: 9 }, () => 1111)];
    for (let x = 1; x <= soma(pesos); x += 7) repartirCentavos(pesos, x).forEach((v, i) => expect(v).toBeLessThanOrEqual(pesos[i]));
    expect(repartirCentavos(pesos, soma(pesos))).toEqual(pesos);
  });
  it("valores de bilhões: a conta continua exata", () => {
    const pesos = [333_333_333_333, 333_333_333_333, 333_333_333_334];
    expect(repartirCentavos(pesos, soma(pesos))).toEqual(pesos);
    expect(soma(repartirCentavos(pesos, 777_777_777_777))).toBe(777_777_777_777);
  });
  it("4.000 sorteios: soma certa, nada negativo, e o próximo centavo nunca tira de ninguém", () => {
    const sorte = sorteador(20261224);
    for (let k = 0; k < 4000; k++) {
      const pesos = pedacos(sorte, sorte(10, 5_000_000), sorte(2, 12)), total = soma(pesos), x = sorte(0, total - 1);
      const a = repartirCentavos(pesos, x), b = repartirCentavos(pesos, x + 1);
      expect(soma(a)).toBe(x);
      expect(repartirCentavos(pesos, total)).toEqual(pesos);
      a.forEach((v, i) => { if (v < 0 || v > pesos[i] || b[i] < v) throw new Error(`sorteio ${k}: ${pesos} em ${x}`); });
    }
  });
});

describe("a conta rateada e paga aos poucos", () => {
  it("o caso da prova do mês: 100,01 em três categorias, paga em 33,34 e 66,67", () => {
    const linhas: LinhaRateio[] = [33.34, 33.34, 33.33].map((valor, i) => ({ categoriaId: `c${i}`, valor, percentual: 0, centros: [] }));
    const a = pedacoDoRateio(linhas, 33.34), b = pedacoDoRateio(linhas, 66.67, 33.34);
    expect(a.map((x, i) => (cent(x.valor) + cent(b[i].valor)) / 100)).toEqual([33.34, 33.34, 33.33]);
  });
  it("6.000 sorteios: baixas, o que falta e a perda somam o rateio, por categoria e centro, em toda divisão", () => {
    const sorte = sorteador(7);
    for (let k = 0; k < 6000; k++) {
      const total = sorte(50, 3_000_000), linhas = rateioSorteado(sorte, total), seq = pedacos(sorte, total, sorte(1, 7));
      const esperado = new Map(linhas.flatMap((l) => (l.centros.length ? l.centros.map((c) => [`${l.categoriaId}|${c.centroCustoId}`, cent(c.valor)] as const) : [[`${l.categoriaId}|`, cent(l.valor)] as const])));
      const obtido = new Map<string, number>();
      let antes = 0;
      for (const v of seq) {
        const partes = dividirPeloRateio({ tipo: "SAIDA", dia: "2026-12-24", valor: v / 100, categoriaId: null }, linhas, false, antes / 100);
        if (soma(partes.map((p) => cent(p.valor))) !== v || partes.some((p) => Number(p.valor) < 0)) throw new Error(`sorteio ${k}: a baixa de ${v} não fecha`);
        for (const p of partes) { const c = `${p.categoriaId}|${p.centroCustoId ?? ""}`; obtido.set(c, (obtido.get(c) ?? 0) + cent(p.valor)); }
        antes += v;
      }
      for (const [c, v] of esperado) if ((obtido.get(c) ?? 0) !== v) throw new Error(`sorteio ${k}: ${c} deu ${obtido.get(c)} e o rateio é ${v}`);
      // O filtro das listas: o recebido mais o que falta é a parte da conta, e a soma das categorias é a conta
      const pago = soma(seq.slice(0, -1)), banco = linhas;
      let valor = 0;
      for (const l of linhas) {
        const f = { categoria: l.categoriaId };
        const r = parteDaContaReceber({ status: "A_RECEBER", valor: total / 100, valorRecebido: pago / 100 }, banco, f)!;
        const g = parteDaContaPagar({ valorTotal: total / 100, valorPago: pago / 100, saldoRestante: (total - pago) / 100 }, banco, f)!;
        const falta = parteFiltrada((total - pago) / 100, linhas, f, false, pago / 100);
        expect([cent(r.valor), cent(g.valorTotal)]).toEqual([cent(l.valor), cent(l.valor)]);
        expect(cent(g.saldoRestante)).toBe(cent(falta));
        expect(cent(r.valorRecebido) + cent(falta)).toBe(cent(l.valor));
        valor += cent(r.valor);
      }
      expect(valor).toBe(total);
    }
  });
  it("2.000 sorteios: o rateio levado para outro valor soma o valor, na linha e nos centros", () => {
    const sorte = sorteador(99);
    for (let k = 0; k < 2000; k++) {
      const linhas = rateioSorteado(sorte, sorte(50, 900_000)), novo = sorte(1, 900_000);
      const r = distribuirRateio(linhas, novo / 100);
      expect(soma(r.map((l) => cent(l.valor)))).toBe(novo);
      for (const l of r) if (l.centros.length) expect(soma(l.centros.map((c) => cent(c.valor)))).toBe(cent(l.valor));
    }
  });
});
