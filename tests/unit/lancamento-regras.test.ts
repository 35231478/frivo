/**
 * O lançamento comum, regras puras (lib/financeiro/lancamento.ts): o que cada tipo decide, o corpo do POST de cada
 * lado e a categoria da receita de produto.
 */
import { describe, expect, it } from "vitest";
import { CONFIG_LANCAMENTO, avisoParcelas, categoriaDeProduto, corpoDoLancamento, type DadosLancamento } from "@/lib/financeiro/lancamento";

const dados: DadosLancamento = {
  contraparteId: "x1", competencia: "2026-12-01", descricao: "  Manutenção  ", valor: 1500, categoriaId: "cat1",
  centroCustoId: "", codigoReferencia: " PC-1 ", vencimento: "2026-12-15", formaPagamento: "", contaBancariaId: "cb1",
  nsu: " 123 ", observacao: "",
};

describe("o que o tipo decide", () => {
  it("receita × despesa", () => {
    const { receita, despesa } = CONFIG_LANCAMENTO;
    expect([receita.contraparte, receita.contraparteObrigatoria, receita.campoContraparte]).toEqual(["Cliente", true, "clienteId"]);
    expect([despesa.contraparte, despesa.contraparteObrigatoria, despesa.campoContraparte]).toEqual(["Fornecedor", false, "fornecedorId"]);
    expect([receita.rotuloConta, despesa.rotuloConta]).toEqual(["Conta de recebimento", "Conta de pagamento"]);
    expect([receita.temNsu, despesa.temNsu]).toEqual([true, false]);
    expect([receita.tipoCategoria, despesa.tipoCategoria]).toEqual(["RECEITA", "DESPESA"]);
    expect([receita.rota, despesa.rota]).toEqual(["/api/contas-receber", "/api/contas-pagar"]);
    expect([receita.avisoUma, despesa.avisoUma, avisoParcelas(3)]).toEqual(["Receita criada.", "Despesa criada.", "3 parcelas criadas."]);
  });
});

describe("o corpo do POST", () => {
  it("receita: cliente, valor e NSU", () => {
    expect(corpoDoLancamento("receita", dados)).toEqual({
      clienteId: "x1", valor: 1500, nsu: "123", dataCompetencia: "2026-12-01", descricao: "Manutenção", categoriaId: "cat1",
      centroCustoId: null, codigoReferencia: "PC-1", dataVencimento: "2026-12-15", formaPagamento: null, contaBancariaId: "cb1",
      observacao: null,
    });
  });
  it("despesa: fornecedor opcional, valorTotal, sem NSU, com o que veio dos encaixes", () => {
    const c = corpoDoLancamento("despesa", { ...dados, contraparteId: "", nsu: null }, { projetoId: "ob1" });
    expect(c).toMatchObject({ fornecedorId: null, valorTotal: 1500, projetoId: "ob1", descricao: "Manutenção" });
    expect(c).not.toHaveProperty("nsu");
    expect(c).not.toHaveProperty("clienteId");
    expect(c).not.toHaveProperty("valor");
  });
  it("parcelado leva as parcelas nos dois lados", () => {
    const parcelas = [{ valor: 750, vencimento: "2026-12-15" }, { valor: 750, vencimento: "2027-01-15" }];
    expect(corpoDoLancamento("receita", { ...dados, parcelas }).parcelas).toEqual(parcelas);
    expect(corpoDoLancamento("despesa", { ...dados, parcelas }).parcelas).toEqual(parcelas);
  });
});

describe("Receita de produto: a categoria de venda de produtos", () => {
  it("acha pelo nome (sem acento nem caixa), só ativa, não grupo, não despesa", () => {
    expect(categoriaDeProduto([{ id: "a", nome: "Serviços" }, { id: "b", nome: "receita de PRODUTOS" }])?.id).toBe("b");
    expect(categoriaDeProduto([{ id: "a", nome: "Venda de produtos" }])?.id).toBe("a");
    expect(categoriaDeProduto([{ id: "a", nome: "Receita de Produtos", ativo: false }])).toBeNull();
    expect(categoriaDeProduto([{ id: "a", nome: "Receita de Produtos", grupo: true }])).toBeNull();
    expect(categoriaDeProduto([{ id: "a", nome: "Produtos", tipo: "DESPESA" }])).toBeNull();
    expect(categoriaDeProduto([{ id: "a", nome: "Manutenção" }])).toBeNull();
  });
  it("a preferida é a do plano padrão", () => {
    expect(categoriaDeProduto([{ id: "p", nome: "Produtos" }, { id: "r", nome: "Receita de Produtos" }])?.id).toBe("r");
  });
});
