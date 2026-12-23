/**
 * Separação com UMA LINHA POR AMBIENTE (a OS que nasce da vistoria): o mesmo tubo e o mesmo cabo aparecem em duas linhas.
 * A fila mostra cada produto uma vez, somado; o aviso de saldo olha a soma, não linha a linha.
 */
import { describe, expect, it } from "vitest";
import { faltaPorProduto, produtosSemSaldo, type MaterialSeparavel } from "@/lib/estoque/separacao";

const m = (id: string, produtoId: string, descricao: string, quantidade: number, separada = 0, unidade = "m"): MaterialSeparavel =>
  ({ id, produtoId, descricao, unidade, quantidade, quantidadeSeparada: separada, estadoSeparacao: separada ? "SEPARADO" : null });

describe("o mesmo produto em duas linhas", () => {
  it("a fila soma por produto, na ordem das linhas, e não conta o que já foi separado", () => {
    expect(faltaPorProduto([m("1", "cabo", "Cabo PP", 8), m("2", "sup", "Suporte", 1, 1, "par"), m("3", "tubo", "Tubo", 1, 0, "rl"), m("4", "cabo", "Cabo PP", 5, 2)]))
      .toEqual([{ descricao: "Cabo PP", falta: 11, unidade: "m" }, { descricao: "Tubo", falta: 1, unidade: "rl" }]);
  });

  it("10 m em estoque não cobrem 8 m e 5 m: avisa, uma vez; cobrindo a soma, não avisa", () => {
    const linha = (agora: number, saldo: number | null, produtoId: string | null = "cabo") => ({ produtoId, descricao: "Cabo PP", saldo, agora });
    expect(produtosSemSaldo([linha(8, 10), linha(5, 10)])).toEqual(["Cabo PP"]);
    expect(produtosSemSaldo([linha(8, 13), linha(5, 13)])).toEqual([]);
    expect(produtosSemSaldo([linha(8, 10), linha(0, 10)])).toEqual([]);
    expect(produtosSemSaldo([linha(8, null), linha(8, 1, null)])).toEqual([]);
  });
});
