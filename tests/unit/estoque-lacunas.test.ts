/**
 * Lacunas de Compras e Estoque (regras puras):
 *  - custo médio: ajuste (redefine), devolução ao fornecedor (desfaz a entrada), custo inválido ignorado;
 *  - lançamento manual "Custo médio": motivo obrigatório, valor ≥ 0, saldo não muda;
 *  - recebimento sem NF: rateio de frete/seguro/impostos/desconto pelo valor do item, custo por unidade do produto com
 *    o fator, desconto em %, parcelas (sobra na última, mensal ou a cada N dias), abatimento da devolução;
 *  - abas do estoque: Disponível, Reservado, Esgotado, Todos.
 */
import { describe, expect, it } from "vitest";
import { entradasPorProduto } from "@/lib/estoque/custo";
import { calcularMovimento, custoMedioMovel, lancamentoManualSchema, valorDoLancamento } from "@/lib/estoque/regras";
import { abaterParcelas, descontoEmReais, parcelasDoRecebimento, ratearRecebimento, recebimentoSchema } from "@/lib/compras/recebimento";
import { recebidoDoItem } from "@/lib/compras/recebimento-calc";
import { abaDoProduto, ehAbaEstoque } from "@/lib/estoque/servidor";

describe("custo médio móvel com ajuste e devolução", () => {
  it("ajuste redefine o médio; as entradas seguintes ponderam a partir dele", () => {
    // 10 un a 10 → médio 10; ajuste para 12 (saldo 10); +10 a 18 → (10×12 + 10×18) / 20 = 15
    expect(custoMedioMovel([
      { quantidade: 10, custoUnitario: 10, saldoApos: 10 },
      { quantidade: 0, custoUnitario: 12, saldoApos: 10, redefine: true },
      { quantidade: 10, custoUnitario: 18, saldoApos: 20 },
    ])).toBe(15);
  });
  it("devolução ao fornecedor pelo custo da compra desfaz a entrada", () => {
    // 10 a 10 + 10 a 20 → 15; devolve 10 a 20 → volta a 10
    expect(custoMedioMovel([
      { quantidade: 10, custoUnitario: 10, saldoApos: 10 },
      { quantidade: 10, custoUnitario: 20, saldoApos: 20 },
      { quantidade: -10, custoUnitario: 20, saldoApos: 10 },
    ])).toBe(10);
  });
  it("devolução que zera o saldo mantém o médio (nada a ponderar)", () => {
    expect(custoMedioMovel([{ quantidade: 5, custoUnitario: 8, saldoApos: 5 }, { quantidade: -5, custoUnitario: 8, saldoApos: 0 }])).toBe(8);
  });
  it("o separado para OS ainda é da empresa: pesa na compra e na devolução seguintes", () => {
    // 10 a 40, tudo separado (saldo 0); chegam 10 a 50 → 45, e não 50: 20 × 45 = 400 + 500
    const compra = { quantidade: 10, custoUnitario: 40, saldoApos: 10 }, chega = { quantidade: 10, custoUnitario: 50, saldoApos: 10, separado: 10 };
    expect(custoMedioMovel([compra, chega])).toBe(45);
    // devolver as 10 a 50 desfaz: sobram as 10 separadas, a 40
    expect(custoMedioMovel([compra, chega, { quantidade: -10, custoUnitario: 50, saldoApos: 0, separado: 10 }])).toBe(40);
  });
  it("o separado em cada momento sai do razão: separar soma; usar e devolver a sobra tiram", () => {
    const m = (tipo: string, quantidade: number, saldoApos: number, custoUnitario: number | null = null) => ({ produtoId: "p", tipo, quantidade, saldoApos, custoUnitario });
    const l = entradasPorProduto([
      m("ENTRADA", 10, 10, 40), m("RESERVA", -6, 4), m("ENTRADA", 4, 8, 50), // 6 separadas
      m("RESERVA", 4, 12), m("SAIDA", -4, 8), m("ENTRADA", 1, 9, 50), // usou 4: restam 2 separadas
      m("DEVOLUCAO", 2, 11), m("ENTRADA", 1, 12, 50), // devolveu a sobra
    ]).get("p")!;
    // A saída do consumo não tem custo de compra: a consulta não a traz; aqui ela não muda o médio
    expect(l.filter((e) => e.mov.tipo === "ENTRADA").map((e) => e.separado)).toEqual([0, 6, 2, 0]);
  });
  it("custo inválido é ignorado", () => {
    expect(custoMedioMovel([{ quantidade: 4, custoUnitario: 5, saldoApos: 4 }, { quantidade: 4, custoUnitario: Number.NaN, saldoApos: 8 }])).toBe(5);
  });
});

describe("lançamento manual Custo médio", () => {
  it("vira AJUSTE de quantidade zero; a devolução ao fornecedor é SAIDA de origem Compra", () => {
    expect(calcularMovimento("CUSTO_MEDIO", 0, 7)).toEqual({ tipo: "AJUSTE", origem: "AJUSTE", delta: 0 });
    expect(calcularMovimento("DEVOLUCAO_COMPRA", 7, 3)).toEqual({ tipo: "SAIDA", origem: "COMPRA", delta: -3 });
  });
  it("exige motivo e valor ≥ 0", () => {
    expect(lancamentoManualSchema.safeParse({ operacao: "CUSTO_MEDIO", custoMedio: "12,50", observacao: "Custo da implantação" }).success).toBe(true);
    const semMotivo = lancamentoManualSchema.safeParse({ operacao: "CUSTO_MEDIO", custoMedio: 12 });
    expect(semMotivo.success).toBe(false);
    const negativo = lancamentoManualSchema.safeParse({ operacao: "CUSTO_MEDIO", custoMedio: -1, observacao: "teste" });
    expect(negativo.success).toBe(false);
    const ok = lancamentoManualSchema.parse({ operacao: "CUSTO_MEDIO", custoMedio: "12,50", observacao: "Custo da implantação" });
    expect(valorDoLancamento(ok)).toBe(0);
  });
});

describe("recebimento sem NF: rateio e parcelas", () => {
  it("rateia frete, seguro e impostos menos o desconto pelo valor do item; o último fica com a sobra", () => {
    const r = ratearRecebimento(
      [{ quantidade: 10, valorUnitario: 10 }, { quantidade: 2, valorUnitario: 50 }, { quantidade: 1, valorUnitario: 100 }],
      { frete: 30, seguro: 3, impostos: 7, outrasDespesas: 0, desconto: 10 },
    );
    expect(r.valorProdutos).toBe(300);
    expect(r.acrescimo).toBe(30);
    expect(r.valorTotal).toBe(330);
    expect(r.itens.map((i) => i.parte)).toEqual([10, 10, 10]);
    // (100 + 10) ÷ 10 = 11; (100 + 10) ÷ 2 = 55; (100 + 10) ÷ 1 = 110
    expect(r.itens.map((i) => i.custoUnitario)).toEqual([11, 55, 110]);
  });
  it("centavos: a soma das partes é exatamente o acréscimo", () => {
    const r = ratearRecebimento([{ quantidade: 1, valorUnitario: 1 }, { quantidade: 1, valorUnitario: 1 }, { quantidade: 1, valorUnitario: 1 }], { frete: 10, seguro: 0, impostos: 0, outrasDespesas: 0, desconto: 0 });
    expect(r.itens.map((i) => i.parte)).toEqual([3.33, 3.33, 3.34]);
  });
  it("desconto em % sobre os produtos", () => {
    expect(descontoEmReais(250, { percentual: 10 })).toBe(25);
    expect(descontoEmReais(250, { valor: 12.345 })).toBe(12.35);
  });
  it("parcelas: sobra dos centavos na última; mensal (fim de mês ajustado) ou a cada N dias", () => {
    expect(parcelasDoRecebimento(100, 3, "2027-01-31", "mensal")).toEqual([
      { valor: 33.33, vencimento: "2027-01-31" }, { valor: 33.33, vencimento: "2027-02-28" }, { valor: 33.34, vencimento: "2027-03-31" },
    ]);
    expect(parcelasDoRecebimento(90, 2, "2027-01-10", 15).map((p) => p.vencimento)).toEqual(["2027-01-10", "2027-01-25"]);
  });
  it("devolução abate da última parcela para a primeira; o que passa do aberto vira falta", () => {
    expect(abaterParcelas([{ id: "a", saldoRestante: 50 }, { id: "b", saldoRestante: 30 }], 40)).toEqual({ abatimentos: [{ id: "b", valor: 30 }, { id: "a", valor: 10 }], falta: 0 });
    expect(abaterParcelas([{ id: "a", saldoRestante: 5 }], 8)).toEqual({ abatimentos: [{ id: "a", valor: 5 }], falta: 3 });
  });
  it("recebido do item: NF + recebimentos − devolvido", () => {
    expect(recebidoDoItem({ vinculos: [{ quantidade: "2" }], recebimentos: [{ quantidade: 5, quantidadeDevolvida: 1 }] })).toBe(6);
  });
  it("corpo: aceita vírgula, exige vencimento e recusa campo estranho", () => {
    const ok = recebimentoSchema.parse({ itens: [{ pedidoItemId: "i1", quantidade: "2,5", valorUnitario: "10,00" }], frete: "1.234,50", primeiroVencimento: "2027-02-01" });
    expect(ok.itens[0].quantidade).toBe(2.5);
    expect(ok.frete).toBe(1234.5);
    expect(ok.parcelas).toBe(1);
    expect(ok.intervalo).toBe("mensal");
    expect(recebimentoSchema.safeParse({ itens: [{ pedidoItemId: "i1", quantidade: 1, valorUnitario: 1 }] }).success).toBe(false);
    expect(recebimentoSchema.safeParse({ itens: [{ pedidoItemId: "i1", quantidade: 1, valorUnitario: 1 }], primeiroVencimento: "2027-02-01", x: 1 }).success).toBe(false);
  });
});

describe("abas do estoque", () => {
  it("Disponível = saldo > 0; Reservado = reservado > 0; Esgotado = saldo ≤ 0; Todos = todos", () => {
    expect(abaDoProduto("disponivel", 3, 0)).toBe(true);
    expect(abaDoProduto("disponivel", 0, 2)).toBe(false);
    expect(abaDoProduto("reservado", 0, 2)).toBe(true);
    expect(abaDoProduto("esgotado", 0, 2)).toBe(true);
    expect(abaDoProduto("esgotado", -1, 0)).toBe(true);
    expect(abaDoProduto("esgotado", 1, 0)).toBe(false);
    expect(abaDoProduto("todos", -5, 0)).toBe(true);
    expect(ehAbaEstoque("reservado")).toBe(true);
    expect(ehAbaEstoque("xyz")).toBe(false);
  });
});
