/**
 * UM DESCONTO SÓ (lote de vendas 2) — lib/orcamentos/desconto-unico, regra pura: o que a pessoa digita vira o desconto dos
 * dois grupos do banco, e o gravado volta como um só quando dá; registro antigo com descontos diferentes não muda sozinho.
 */
import { describe, expect, it } from "vitest";
import { descontoUnicoDe, repartirDesconto } from "@/lib/orcamentos/desconto-unico";
import { idsParaImprimir, MAX_IMPRIMIR } from "@/lib/orcamentos/imprimir-lote";

describe("repartirDesconto", () => {
  it("percentual: o mesmo nos dois; valor: na proporção, sem perder centavo", () => {
    expect(repartirDesconto({ valor: 10, tipo: "PERCENTUAL" }, 500, 100)).toEqual({ descontoServicos: 10, tipoDescontoServicos: "PERCENTUAL", descontoProdutos: 10, tipoDescontoProdutos: "PERCENTUAL" });
    const r = repartirDesconto({ valor: 100, tipo: "VALOR" }, 333.33, 666.66);
    expect(Number((r.descontoServicos + r.descontoProdutos).toFixed(2))).toBe(100);
    expect(r.descontoServicos).toBeCloseTo(33.33, 2);
  });
  it("sem itens o valor não se perde; maior que o total para no total", () => {
    expect(repartirDesconto({ valor: 50, tipo: "VALOR" }, 0, 0)).toMatchObject({ descontoServicos: 50, descontoProdutos: 0 });
    const r = repartirDesconto({ valor: 900, tipo: "VALOR" }, 500, 100);
    expect(r.descontoServicos + r.descontoProdutos).toBe(600);
  });
});

describe("descontoUnicoDe", () => {
  const g = (ds: number, ts: any, dp: number, tp: any) => ({ descontoServicos: ds, tipoDescontoServicos: ts, descontoProdutos: dp, tipoDescontoProdutos: tp });
  it("vai e volta", () => {
    for (const d of [{ valor: 60, tipo: "VALOR" as const }, { valor: 12.5, tipo: "PERCENTUAL" as const }, { valor: 0, tipo: "VALOR" as const }]) {
      expect(descontoUnicoDe(repartirDesconto(d, 500, 100), 500, 100)).toEqual(d);
    }
  });
  it("só um grupo com itens: o desconto dele é o da venda", () => {
    expect(descontoUnicoDe(g(10, "PERCENTUAL", 0, "VALOR"), 500, 0)).toEqual({ valor: 10, tipo: "PERCENTUAL" });
    expect(descontoUnicoDe(g(0, "VALOR", 7, "VALOR"), 0, 100)).toEqual({ valor: 7, tipo: "VALOR" });
  });
  it("descontos diferentes (registro antigo): null, para não mudar o total ao salvar", () => {
    expect(descontoUnicoDe(g(10, "PERCENTUAL", 20, "VALOR"), 500, 100)).toBeNull();
    expect(descontoUnicoDe(g(10, "PERCENTUAL", 5, "PERCENTUAL"), 500, 100)).toBeNull();
    expect(descontoUnicoDe(g(50, "VALOR", 0, "VALOR"), 500, 100)).toBeNull();
  });
});

describe("idsParaImprimir", () => {
  it("sem repetir, sem lixo, na ordem e até o máximo", () => {
    expect(idsParaImprimir("b, a,b,,x y,<script>")).toEqual(["b", "a"]);
    expect(idsParaImprimir(undefined)).toEqual([]);
    expect(idsParaImprimir(Array.from({ length: 80 }, (_, i) => `i${i}`).join(","))).toHaveLength(MAX_IMPRIMIR);
  });
});
