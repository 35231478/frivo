/** Venda só de peças: a receita é de venda de produtos (Edione, 24/12). O frete acompanha o produto; outra despesa cobrada é serviço. */
import { describe, expect, it } from "vitest";
import { CATEGORIA_DA_OPERACAO } from "@/lib/empresa/padroes-financeiros";
import { OPERACOES_PADRAO, PLANO_PADRAO, categoriaSugerida, soDeProdutos } from "@/lib/financeiro/plano-categorias";

describe("Venda só de produtos", () => {
  it("só com produto e nada de serviço nem de outra despesa", () => {
    expect(soDeProdutos({ servicos: 0, produtos: 2, outrasDespesas: 0 })).toBe(true);
    expect(soDeProdutos({ servicos: 1, produtos: 2, outrasDespesas: 0 })).toBe(false);
    expect(soDeProdutos({ servicos: 0, produtos: 2, outrasDespesas: 30 })).toBe(false);
    expect(soDeProdutos({ servicos: 0, produtos: 0, outrasDespesas: 0 })).toBe(false);
  });

  it("a operação tem a sugestão do plano padrão, e a empresa nova nasce com ela", () => {
    const op = OPERACOES_PADRAO.find((o) => o.id === "VENDA_PRODUTO")!;
    const itens = PLANO_PADRAO.flatMap((g) => g.categorias.map((nome) => ({ id: nome, nome, tipo: g.tipo })));
    expect(categoriaSugerida(op, itens)?.nome).toBe("Receita de Produtos");
    // Com nome fixo aqui, a sugestão não seria usada por criarFinanceiroPadrao
    expect(CATEGORIA_DA_OPERACAO.VENDA_PRODUTO).toBeUndefined();
  });
});
