/**
 * Contas a pagar: o filtro em texto da impressão da lista (período e cada filtro da tela, com os nomes; o id que não é
 * da empresa não mostra nome) e a origem de uma conta (a coluna Origem da planilha), pelas regras do filtro. A antiga
 * Relação de contas a pagar em PDF saiu (a Relação agora é a tela do CA, relacao-contas).
 */
import { describe, expect, it } from "vitest";
import { textoDoFiltroPagar } from "@/lib/financeiro/relacao-pagar";
import { origemPagarDaConta } from "@/lib/financeiro/lista-pagar";

const CATEGORIAS = [{ id: "cat1", nome: "Peças", cor: "#0E7490", ativo: true }];

describe("o filtro em texto (Contas a pagar)", () => {
  it("só o período: uma linha", () => {
    expect(textoDoFiltroPagar({}, "Novembro de 2026")).toEqual(["Vencimento: Novembro de 2026"]);
  });

  it("cada filtro ligado, na ordem da tela, com os nomes do cadastro (e não os ids)", () => {
    const sp = {
      card: "VENCIDO", fornecedor: "  NF 4521  ", contas: "cbA,branco", fornecedorId: "f1", categoria: "cat1", centro: "cc1",
      lancDe: "2026-11-01", lancAte: "2026-11-30", forma: "PIX", origem: "RECORRENTE", prevDe: "2026-12-01", pagAte: "2026-11-15",
      recorrencia: "SIM", status: "VENCIDO", agendado: "SIM", boleto: "NAO", valorMin: "100", valorMax: "2500.5", cancelados: "1",
      cadDe: "2026-10-01", ordem: "total", pagina: "2",
    };
    expect(textoDoFiltroPagar(sp, "Todo o período", {
      fornecedores: [{ id: "f1", nome: "Elétrica Fictícia" }], categorias: CATEGORIAS, centros: [{ id: "cc1", nome: "Obras" }], contas: [{ id: "cbA", nome: "Inter PJ" }],
    })).toEqual([
      "Vencimento: Todo o período",
      "Resumo: Vencidos",
      'Pesquisa: "NF 4521"',
      "Conta: Inter PJ, (Em branco)",
      "Fornecedor: Elétrica Fictícia",
      "Categoria: Peças",
      "Centro de custo: Obras",
      "Data do lançamento: 01/11/2026 a 30/11/2026",
      "Forma de pagamento: PIX",
      // O valor antigo da URL ("RECORRENTE") vale como Repetição
      "Origem: Repetição",
      "Previsão de pagamento: a partir de 01/12/2026",
      "Pagamento: até 15/11/2026",
      "Recorrência: Sim",
      "Situação: Vencido",
      "Situação do agendamento: Agendadas",
      "Vinculado a boleto: Não",
      "Valor: de R$ 100,00 até R$ 2.500,50",
      "Data de cadastro: a partir de 01/10/2026",
      "Com as canceladas",
    ]);
  });

  it("id fora do cadastro da empresa: não mostra nome; origem e situação inventadas não entram; cancelada filtrada não repete", () => {
    expect(textoDoFiltroPagar({ fornecedorId: "fX", categoria: "catX", contas: "nenhuma", origem: "INVENTADA", status: "XYZ", agendado: "TALVEZ" }, "Hoje")).toEqual([
      "Vencimento: Hoje", "Conta: nenhuma", "Fornecedor: (fornecedor não encontrado)", "Categoria: (categoria não encontrada)",
    ]);
    expect(textoDoFiltroPagar({ status: "CANCELADO", cancelados: "1" }, "Hoje")).toEqual(["Vencimento: Hoje", "Situação: Cancelado"]);
  });
});

describe("a origem de uma conta (a coluna Origem da planilha)", () => {
  it("pelas regras do filtro; na dúvida, nota, pedido, repetição, despesa de campo, veículo, comissão; o resto é manual", () => {
    expect(origemPagarDaConta({})).toBe("MANUAL");
    expect(origemPagarDaConta({ notaCompraId: "n", recorrenciaId: "r" })).toBe("NF");
    expect(origemPagarDaConta({ pedidoCompraId: "p" })).toBe("PEDIDO");
    expect(origemPagarDaConta({ recorrenciaId: "r" })).toBe("REPETICAO");
    expect(origemPagarDaConta({ deDespesaCampo: true })).toBe("DESPESA_CAMPO");
    expect(origemPagarDaConta({ deVeiculo: true })).toBe("VEICULO");
    expect(origemPagarDaConta({ deComissao: true })).toBe("COMISSAO");
  });
});
