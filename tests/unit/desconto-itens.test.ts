/** Linha 730: o desconto fica nos itens a que pertence (lib/financeiro/desconto-itens.ts) */
import { describe, expect, it } from "vitest";
import { descricaoDaLinha } from "@/lib/contratos/itens";
import { precosDaFatura, precosDoOrcamento, type LinhaDaFatura } from "@/lib/financeiro/desconto-itens";
import { descontosDaVenda, itensDaVenda, type ItemBruto } from "@/lib/financeiro/vendas-detalhe";

const linha = (p: Partial<LinhaDaFatura> & { descricao: string; valorTotal: number }): LinhaDaFatura => ({ quantidade: 1, tipo: "SERVICO", orcamentoId: null, ordemServicoId: null, osItemId: null, ...p });
const contrato = { id: "k1", numero: "101", valorMensal: 900, descontoTipo: "VALOR" as const, desconto: 100, itens: [{ servicoId: null, descricao: "Manutenção", quantidade: 1, valorUnitario: 1000 }] };
const base = { contratos: [], ligados: [], orcamentos: new Map(), ano: 2026, mes: 6 };

describe("o desconto por item", () => {
  it("orçamento: o desconto dos produtos não tira valor dos serviços; o ISS é só dos serviços", () => {
    expect(precosDoOrcamento({ servicos: [1000], produtos: [300, 200], descontoProdutos: 100 })).toEqual({
      servicos: [{ desconto: 0, liquido: 1000 }], produtos: [{ desconto: 60, liquido: 240 }, { desconto: 40, liquido: 160 }],
    });
    expect(precosDoOrcamento({ servicos: [1000], produtos: [500], descontoServicos: 10, tipoDescontoServicos: "PERCENTUAL", issAliquota: 5 })).toEqual({
      servicos: [{ desconto: 100, liquido: 945 }], produtos: [{ desconto: 0, liquido: 500 }],
    });
  });

  it("a venda: cada item leva o líquido dele, e a soma é a venda", () => {
    const itens: ItemBruto[] = [
      { tipo: "servico", chave: "s", nome: "S", quantidade: 1, valorTotal: 1000, desconto: 0, liquido: 1000 },
      { tipo: "produto", chave: "p", nome: "P", quantidade: 1, valorTotal: 500, desconto: 100, liquido: 400 },
    ];
    const v = { contaId: "c", clienteId: "x", cliente: "X", dia: "2026-06-01", valor: 1400, vendedorId: null, vendedor: null };
    expect(itensDaVenda(v, itens).map((i) => i.valor)).toEqual([1000, 400]);
    expect(descontosDaVenda(100, itens)).toEqual([0, 10000]);
    // Sem o desconto por item (o geral de antes), segue na proporção
    expect(descontosDaVenda(150, itens.map(({ desconto: _d, liquido: _l, ...i }) => i))).toEqual([10000, 5000]);
  });

  it("fatura: o desconto do contrato sai só da mensalidade; o que sobra é da fatura inteira", () => {
    const linhas = [linha({ descricao: "Contrato 101 — mensalidade", valorTotal: 1000 }), linha({ descricao: "OS 7 — Limpeza", valorTotal: 500, ordemServicoId: "os7" })];
    const f = { ...base, linhas, contratos: [contrato], ligados: ["k1"] };
    expect(precosDaFatura({ ...f, desconto: 100 }).map((p) => p.liquido)).toEqual([900, 500]);
    expect(precosDaFatura({ ...f, desconto: 240 }).map((p) => p.desconto)).toEqual([190, 50]);
    // Mudado à mão para menos que o do contrato: vale a proporção
    expect(precosDaFatura({ ...f, desconto: 60 }).map((p) => p.desconto)).toEqual([40, 20]);
    expect(precosDaFatura({ ...f, desconto: 0 }).map((p) => p.desconto)).toEqual([0, 0]);
  });

  it("contrato de 4 em 4 meses (#1725): a linha leva a referência do intervalo, e o desconto continua só nela", () => {
    const de4 = { ...contrato, periodicidade: "TRIMESTRAL", intervaloMeses: 4 };
    const linhas = [linha({ descricao: descricaoDaLinha(de4, "Manutenção", 2026, 6), valorTotal: 1000 }), linha({ descricao: "OS 7 — Limpeza", valorTotal: 500, ordemServicoId: "os7" })];
    const f = { ...base, linhas, ligados: ["k1"], desconto: 100 };
    expect(precosDaFatura({ ...f, contratos: [de4] }).map((p) => p.liquido)).toEqual([900, 500]);
    // Sem ler o intervalo, a linha não era reconhecida e o desconto se espalhava
    expect(precosDaFatura({ ...f, contratos: [{ ...de4, intervaloMeses: null }] }).map((p) => p.liquido)).not.toEqual([900, 500]);
  });

  it("fatura de orçamento de antes de 23/12: o desconto do grupo; a de hoje já tem o desconto na linha", () => {
    const orc = { servicos: [{ quantidade: 1, valorUnitario: 1000, valorTotal: 1000 }], produtos: [{ quantidade: 1, valorUnitario: 500, valorTotal: 500 }], descontoProdutos: 100 };
    const orcamentos = new Map([["o1", orc]]);
    const linhas = [linha({ descricao: "Instalação", valorTotal: 1000, orcamentoId: "o1" }), linha({ descricao: "Filtro", tipo: "PRODUTO", valorTotal: 500, orcamentoId: "o1" })];
    expect(precosDaFatura({ ...base, linhas, orcamentos, desconto: 100 }).map((p) => p.liquido)).toEqual([1000, 400]);
    const hoje = [linhas[0], { ...linhas[1], valorTotal: 400 }];
    expect(precosDaFatura({ ...base, linhas: hoje, orcamentos, desconto: 140 }).map((p) => p.desconto)).toEqual([100, 40]);
  });
});
