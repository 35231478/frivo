/** A regra da Nova compra (lib/compras/movimento): movimento, totais, parcelas, previsão e o que falta em cada caso */
import { describe, expect, it } from "vitest";
import { SEM_CUSTOS, faltaNaCompra, lerParcelas, motivoParcelas, movimentoDoPedido, parcelasParaTotal, previsaoDoPedido, statusDoMovimento, totaisDaCompra } from "@/lib/compras/movimento";

const HOJE = "2026-12-23";
const base = {
  movimento: "COMPRA" as const, tipoCompra: "PRODUTO" as const, fornecedorId: "f1", dataCompra: HOJE, prazoNecessario: null, dataRecebimento: HOJE, categoriaId: "c1",
  gerarFinanceiro: true, custos: SEM_CUSTOS, parcelas: [{ vencimento: "2027-01-22", valor: 200 }],
  itens: [{ produtoId: "p1", descricao: "Filtro", quantidade: 2, valorEstimado: 100 }],
};

describe("movimento", () => {
  it("o encerrado manda; em aberto, o escolhido; pedido antigo, pela situação", () => {
    expect(movimentoDoPedido({ status: "CANCELADO", movimento: "PEDIDO" })).toBe("CANCELADA");
    expect(movimentoDoPedido({ status: "CONCLUIDO", movimento: "PEDIDO" })).toBe("COMPRA");
    expect(movimentoDoPedido({ status: "PARCIAL", movimento: "COTACAO" })).toBe("PEDIDO");
    expect(movimentoDoPedido({ status: "COTANDO", movimento: "PEDIDO" })).toBe("PEDIDO");
    expect(movimentoDoPedido({ status: "COTANDO", movimento: null })).toBe("COTACAO");
    expect(movimentoDoPedido({ status: "SOLICITADO" })).toBe("PEDIDO");
    expect(statusDoMovimento("COTACAO", "SOLICITADO")).toBe("COTANDO");
    expect(statusDoMovimento(null, "SOLICITADO")).toBe("SOLICITADO");
  });
});

describe("total e parcelas", () => {
  it("total da compra: linhas arredondadas, custos somados e desconto abatido", () => {
    expect(totaisDaCompra([{ quantidade: 3, valorEstimado: 33.333 }, { quantidade: 1, valorEstimado: null }], { frete: 10, seguro: 1, impostos: 2, outrasDespesas: 3, desconto: 6 }))
      .toEqual({ itens: 100, total: 110 });
  });
  it("uma parcela só vale; a soma precisa bater com o total", () => {
    expect(motivoParcelas(200, [{ vencimento: "2027-01-22", valor: 200 }])).toBeNull();
    expect(motivoParcelas(200, [{ vencimento: "2027-01-22", valor: 150 }])).toContain("As parcelas somam");
    expect(motivoParcelas(200, [])).toBe("Informe o vencimento.");
    expect(motivoParcelas(200, [{ vencimento: "", valor: 100 }, { vencimento: "2027-01-22", valor: 100 }])).toBe("Informe o vencimento da parcela 1.");
  });
  it("o mesmo combinado para outro total mantém os vencimentos e fecha a soma", () => {
    const r = parcelasParaTotal([{ vencimento: "2027-01-10", valor: 100 }, { vencimento: "2027-02-10", valor: 200 }], 100);
    expect(r.map((p) => p.vencimento)).toEqual(["2027-01-10", "2027-02-10"]);
    expect(Math.round(r.reduce((s, p) => s + p.valor, 0) * 100)).toBe(10000);
    expect(lerParcelas([{ vencimento: "x", valor: 1 }])).toEqual([]);
  });
});

describe("previsão do pedido no fluxo de caixa", () => {
  const pedido = {
    status: "SOLICITADO", movimento: "PEDIDO", gerarFinanceiro: true, prazo: "2027-01-05", custos: { ...SEM_CUSTOS, frete: 20 },
    parcelas: [{ vencimento: "2027-01-10", valor: 60 }, { vencimento: "2027-02-10", valor: 60 }], itens: [{ quantidade: 10, valorEstimado: 10, recebido: 0 }],
  };
  it("entra com as parcelas; sem condição, no prazo", () => {
    expect(previsaoDoPedido(pedido)).toEqual(pedido.parcelas);
    expect(previsaoDoPedido({ ...pedido, parcelas: null })).toEqual([{ vencimento: "2027-01-05", valor: 120 }]);
  });
  it("recebido pela metade, só a outra metade; cotação, pedido antigo, encerrado e sem financeiro ficam fora", () => {
    expect(previsaoDoPedido({ ...pedido, status: "PARCIAL", itens: [{ quantidade: 10, valorEstimado: 10, recebido: 5 }] }).reduce((s, p) => s + p.valor, 0)).toBe(60);
    for (const x of [{ movimento: "COTACAO" }, { movimento: null }, { status: "CONCLUIDO" }, { status: "CANCELADO" }, { gerarFinanceiro: false }]) expect(previsaoDoPedido({ ...pedido, ...x })).toEqual([]);
  });
});

describe("o que falta para salvar", () => {
  it("Compra completa: nada", () => expect(faltaNaCompra(base, HOJE)).toEqual({}));
  it("Compra: produto do cadastro, fornecedor, datas, categoria e valor", () => {
    expect(faltaNaCompra({ ...base, fornecedorId: null, dataCompra: null, dataRecebimento: null, categoriaId: null, itens: [{ descricao: "Filtro", quantidade: 0, valorEstimado: null }] }, HOJE)).toEqual({
      "itens.0.produtoId": "Escolha o produto do cadastro.", "itens.0.quantidade": "Maior que zero.", "itens.0.valorEstimado": "Informe o valor.",
      fornecedorId: "Escolha o fornecedor.", dataCompra: "Informe a data da compra.", dataRecebimento: "Informe a data de recebimento.", categoriaId: "Escolha a categoria.",
    });
    expect(faltaNaCompra({ ...base, dataRecebimento: "2026-12-24" }, HOJE)).toEqual({ dataRecebimento: "A data de recebimento não pode ser depois de hoje." });
  });
  it("Compra de serviços não pede produto; sem Gerar financeiro ou sem o módulo, não pede categoria nem parcela", () => {
    expect(faltaNaCompra({ ...base, tipoCompra: "SERVICO", itens: [{ descricao: "Frete avulso", quantidade: 1, valorEstimado: 200 }] }, HOJE)).toEqual({});
    expect(faltaNaCompra({ ...base, gerarFinanceiro: false, categoriaId: null, parcelas: [] }, HOJE)).toEqual({});
    expect(faltaNaCompra({ ...base, categoriaId: null, parcelas: [] }, HOJE, false)).toEqual({});
  });
  it("Cotação pede só o item; Pedido pede a data prevista; Cancelada pede o motivo", () => {
    expect(faltaNaCompra({ ...base, movimento: "COTACAO", fornecedorId: null, dataCompra: null, categoriaId: null, parcelas: [], itens: [{ descricao: "Filtro", quantidade: 1 }] }, HOJE)).toEqual({});
    expect(faltaNaCompra({ ...base, movimento: "PEDIDO" }, HOJE)).toEqual({ prazoNecessario: "Informe a data prevista." });
    expect(faltaNaCompra({ ...base, movimento: "CANCELADA" }, HOJE)).toEqual({ motivoCancelamento: "Informe o motivo." });
  });
  it("desconto maior que a compra e repetição com data passada são recusados", () => {
    expect(faltaNaCompra({ ...base, custos: { ...SEM_CUSTOS, desconto: 201 } }, HOJE)).toEqual({ desconto: "O desconto passou do valor da compra." });
    expect(faltaNaCompra({ ...base, repetir: { proximaEm: HOJE, fimEm: "2026-12-01" } }, HOJE)).toMatchObject({ proximaEm: expect.any(String), fimEm: expect.any(String) });
  });
});
