/**
 * Frente F (item 4): regras puras de produtos em lote.
 *  - preço reajustado: %, R$, definir; centavos; nunca negativo; sem preço só muda em "definir";
 *  - validação do lote (percentual, valor, ids) e o texto do reajuste;
 *  - a escolha da tela (aumentar/diminuir, somar/subtrair) vira tipo e valor com sinal;
 *  - EAN-13: dígito verificador, UPC-A com 0 na frente, barras (95 módulos) e código inválido.
 */
import { describe, expect, it } from "vitest";
import { arredondarPreco, itensDoReajuste, precoReajustado, reajusteSchema, textoDoReajuste } from "@/lib/produtos/reajuste";
import { barrasEan13, digitoEan13, ean13DoGtin, retangulosEan13 } from "@/lib/produtos/ean";
import { hrefEtiquetasProduto, MAX_ETIQUETAS_PRODUTO } from "@/lib/produtos/etiqueta";
import { tipoEValor } from "@/components/produtos/acoes-produtos";

describe("preço reajustado", () => {
  it("percentual, valor e definir, em centavos", () => {
    expect(precoReajustado(100, "PERCENTUAL", 10)).toBe(110);
    expect(precoReajustado(38.9, "PERCENTUAL", 7.5)).toBe(41.82);
    expect(precoReajustado(100, "PERCENTUAL", -20)).toBe(80);
    expect(precoReajustado(49.9, "VALOR", 5)).toBe(54.9);
    expect(precoReajustado(49.9, "VALOR", -10)).toBe(39.9);
    expect(precoReajustado(49.9, "DEFINIR", 59.9)).toBe(59.9);
  });
  it("nunca negativo; sem preço só muda em definir", () => {
    expect(precoReajustado(5, "VALOR", -10)).toBe(0);
    expect(precoReajustado(null, "PERCENTUAL", 10)).toBeNull();
    expect(precoReajustado(null, "VALOR", 10)).toBeNull();
    expect(precoReajustado(null, "DEFINIR", 12.5)).toBe(12.5);
  });
});

describe("margem, arredondamento e preço digitado", () => {
  it("margem sobre a venda a partir do custo; sem custo não muda", () => {
    expect(precoReajustado(90, "MARGEM", 30, { custo: 70 })).toBe(100);
    expect(precoReajustado(90, "MARGEM", 30, { custo: 70, arredondar: "NOVENTA_E_NOVE" })).toBe(100.99);
    expect(precoReajustado(90, "MARGEM", 30, { custo: null })).toBeNull();
    expect(precoReajustado(90, "INDIVIDUAL", 0)).toBe(90);
  });
  it("arredonda sempre para cima, no final escolhido; zero e sem arredondamento ficam", () => {
    expect([12.3, 12.9, 12.95, 0.01].map((v) => arredondarPreco(v, "NOVENTA"))).toEqual([12.9, 12.9, 13.9, 0.9]);
    expect([12, 12.01].map((v) => arredondarPreco(v, "INTEIRO"))).toEqual([12, 13]);
    expect(arredondarPreco(0, "NOVENTA")).toBe(0);
    expect(arredondarPreco(10.005)).toBe(10.01);
  });
  it("margem fora de 0 a 99,99 e preço digitado negativo são recusados", () => {
    expect(reajusteSchema.safeParse({ ids: ["a"], tipo: "MARGEM", valor: 100 }).success).toBe(false);
    expect(reajusteSchema.safeParse({ ids: ["a"], tipo: "INDIVIDUAL", valor: 0, precos: { a: -1 } }).success).toBe(false);
    expect(tipoEValor("MARGEM", "35,5")).toEqual({ tipo: "MARGEM", valor: 35.5 });
  });
});

describe("validação do lote", () => {
  const ok = { ids: ["a"], tipo: "PERCENTUAL", valor: 10 };
  it("aceita e normaliza o motivo", () => {
    expect(reajusteSchema.parse({ ...ok, motivo: "  " })).toMatchObject({ motivo: null });
    expect(reajusteSchema.parse({ ...ok, valor: "5,5".replace(",", ".") }).valor).toBe(5.5);
  });
  it("recusa percentual zero, ≤ −100 ou > 1000; valor zero; preço negativo; lote vazio", () => {
    expect(reajusteSchema.safeParse({ ...ok, valor: 0 }).success).toBe(false);
    expect(reajusteSchema.safeParse({ ...ok, valor: -100 }).success).toBe(false);
    expect(reajusteSchema.safeParse({ ...ok, valor: 1001 }).success).toBe(false);
    expect(reajusteSchema.safeParse({ ...ok, tipo: "VALOR", valor: 0 }).success).toBe(false);
    expect(reajusteSchema.safeParse({ ...ok, tipo: "DEFINIR", valor: -1 }).success).toBe(false);
    expect(reajusteSchema.safeParse({ ...ok, tipo: "DEFINIR", valor: 0 }).success).toBe(true);
    expect(reajusteSchema.safeParse({ ...ok, ids: [] }).success).toBe(false);
    expect(reajusteSchema.safeParse({ ...ok, tipo: "OUTRO" }).success).toBe(false);
  });
  it("texto do reajuste", () => {
    expect(textoDoReajuste("PERCENTUAL", 10)).toBe("10% acima");
    expect(textoDoReajuste("PERCENTUAL", -7.5)).toBe("7,5% abaixo");
    expect(textoDoReajuste("VALOR", -5).replace(/\s/g, " ")).toBe("R$ 5,00 abaixo");
    expect(textoDoReajuste("DEFINIR", 49.9).replace(/\s/g, " ")).toBe("R$ 49,90 para todos");
  });
  it("itens gravados: só os de forma certa", () => {
    expect(itensDoReajuste([{ produtoId: "a", antes: 10, depois: 11 }, { produtoId: "b", antes: null, depois: 5 }, { x: 1 }, null])).toEqual([
      { produtoId: "a", antes: 10, depois: 11 }, { produtoId: "b", antes: null, depois: 5 },
    ]);
    expect(itensDoReajuste("x")).toEqual([]);
  });
});

describe("a escolha da tela vira tipo e valor", () => {
  it("aumentar/diminuir %, somar/subtrair R$, definir; vazio, zero ou negativo digitado = nada", () => {
    expect(tipoEValor("MAIS_PCT", "10")).toEqual({ tipo: "PERCENTUAL", valor: 10 });
    expect(tipoEValor("MENOS_PCT", "7,5")).toEqual({ tipo: "PERCENTUAL", valor: -7.5 });
    expect(tipoEValor("MAIS_RS", "1.234,50")).toEqual({ tipo: "VALOR", valor: 1234.5 });
    expect(tipoEValor("MENOS_RS", "5")).toEqual({ tipo: "VALOR", valor: -5 });
    expect(tipoEValor("DEFINIR", "0")).toEqual({ tipo: "DEFINIR", valor: 0 });
    expect(tipoEValor("MAIS_PCT", "")).toBeNull();
    expect(tipoEValor("MAIS_PCT", "0")).toBeNull();
    expect(tipoEValor("MAIS_RS", "-3")).toBeNull();
    expect(tipoEValor("MAIS_RS", "abc")).toBeNull();
  });
});

describe("EAN-13", () => {
  it("dígito verificador e GTIN gravado", () => {
    expect(digitoEan13("789123456789")).toBe(5);
    expect(ean13DoGtin("7891234567895")).toBe("7891234567895");
    expect(ean13DoGtin("789-1234567895")).toBe("7891234567895");
    expect(ean13DoGtin("7891234567891")).toBeNull(); // dígito errado
    expect(ean13DoGtin("036000291452")).toBe("0036000291452"); // UPC-A
    expect(ean13DoGtin("12345678")).toBeNull(); // EAN-8: só os números na etiqueta
    expect(ean13DoGtin(null)).toBeNull();
  });
  it("95 módulos com as guardas; retângulos juntam as barras vizinhas", () => {
    const b = barrasEan13("7891234567895");
    expect(b).toHaveLength(95);
    expect(b.slice(0, 3)).toBe("101");
    expect(b.slice(45, 50)).toBe("01010");
    expect(b.slice(-3)).toBe("101");
    const r = retangulosEan13("7891234567895");
    expect(r.reduce((s, x) => s + x.w, 0)).toBe([...b].filter((c) => c === "1").length);
    expect(r[0]).toEqual({ x: 0, w: 1 });
  });
});

describe("link da etiqueta", () => {
  it("os ids na URL, até o máximo", () => {
    expect(hrefEtiquetasProduto(["a", "b"])).toBe("/configuracoes/produtos/etiquetas?ids=a,b");
    const muitos = Array.from({ length: MAX_ETIQUETAS_PRODUTO + 5 }, (_, i) => `p${i}`);
    expect(hrefEtiquetasProduto(muitos).split(",")).toHaveLength(MAX_ETIQUETAS_PRODUTO);
  });
});
