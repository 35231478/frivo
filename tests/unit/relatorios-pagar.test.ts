/**
 * Contas a pagar, P8 (proposta, Parte 4): as regras puras da Relação de contas a pagar e da planilha.
 *  - o filtro em texto (período e cada filtro da tela de Contas a pagar, com os nomes; o id que não é da empresa não
 *    mostra nome);
 *  - o modelo: o agrupamento comum com o receber (por vencimento, sem vencimento no fim), subtotal e total em
 *    centavos; fornecedor, "2/3", "2 categorias", situação com o Agendado, Pago e Em aberto como a lista;
 *  - o PDF com os títulos do pagar (Fornecedor, Pago) e o desenho de sempre;
 *  - a origem de uma conta (a coluna Origem da planilha), pelas regras do filtro.
 */
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { linhaDaContaPagar, montarRelacaoPagar, textoDoFiltroPagar, type ContaPagarDaRelacao } from "@/lib/financeiro/relacao-pagar";
import { colunasDaRelacao, desenharRelacao } from "@/lib/financeiro/relacao-receber-pdf";
import { montarRelacao } from "@/lib/financeiro/relacao-receber";
import { origemPagarDaConta } from "@/lib/financeiro/lista-pagar";

const AGORA = new Date("2026-11-15T15:00:00.000Z"); // 15/11/2026, meio-dia em Brasília
const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const conta = (numero: string, o: Partial<ContaPagarDaRelacao> = {}): ContaPagarDaRelacao => ({
  numero, descricao: `Conta ${numero}`, fornecedor: "Elétrica Fictícia", status: "PENDENTE", valorTotal: 100, valorPago: 0, saldoRestante: 100,
  dataVencimento: dia("2026-11-20"), categoriaId: null, ...o,
});
const CATEGORIAS = [{ id: "cat1", nome: "Peças", cor: "#0E7490", ativo: true }];
const modelo = (contas: ContaPagarDaRelacao[], o: { noFiltro?: number } = {}) =>
  montarRelacaoPagar({ contas, categorias: CATEGORIAS, empresa: "Clima Fictício Ltda", filtro: ["Vencimento: Todo o período"], geradoEm: "15/11/2026 às 12:00", agora: AGORA, ...o });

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

describe("o modelo da relação", () => {
  it("a linha como a lista: fornecedor, número com '2/3', '2 categorias', Agendado, Pago e Em aberto em centavos", () => {
    expect(linhaDaContaPagar(conta("NF-2", { parcelaNumero: 2, parcelaTotal: 3, categoriaId: "cat1" }), CATEGORIAS, AGORA)).toEqual({
      numero: "NF-2 (2/3)", cliente: "Elétrica Fictícia", descricao: "Conta NF-2", categoria: "Peças", situacao: "A vencer",
      valor: 10000, recebido: 0, emAberto: 10000,
    });
    const parcial = linhaDaContaPagar(conta("P", { status: "PAGO_PARCIAL", valorTotal: 1000, valorPago: 400.1, saldoRestante: 599.9, categoriasRateio: 2, agendadoEm: dia("2026-11-14") }), CATEGORIAS, AGORA);
    expect(parcial).toMatchObject({ categoria: "2 categorias", situacao: "Agendado", valor: 100000, recebido: 40010, emAberto: 59990 });
    // Paga: o agendado não aparece mais (como o selo da lista); cancelada: "—" no Em aberto
    expect(linhaDaContaPagar(conta("Q", { status: "PAGO_TOTAL", valorPago: 100, saldoRestante: 0, agendadoEm: dia("2026-11-14") }), CATEGORIAS, AGORA)).toMatchObject({ situacao: "Pago", emAberto: 0 });
    expect(linhaDaContaPagar(conta("C", { status: "CANCELADO" }), CATEGORIAS, AGORA)).toMatchObject({ situacao: "Cancelado", emAberto: null });
    expect(linhaDaContaPagar(conta("V", { status: "VENCIDO", dataVencimento: dia("2026-11-10") }), CATEGORIAS, AGORA).situacao).toMatch(/^Vencid/);
  });

  it("agrupada por vencimento (o mais antigo primeiro; sem vencimento no fim), na ordem da tela dentro do dia; somas em centavos", () => {
    const m = modelo([
      conta("B", { valorTotal: 0.1, saldoRestante: 0.1 }),
      conta("SEM", { dataVencimento: null, valorTotal: 0.2, saldoRestante: 0.2 }),
      conta("A", { dataVencimento: dia("2026-11-01"), status: "PAGO_TOTAL", valorTotal: 50, valorPago: 50, saldoRestante: 0 }),
      conta("C", { valorTotal: 0.2, saldoRestante: 0.2 }),
      conta("X", { status: "CANCELADO", valorTotal: 999, saldoRestante: 999 }),
    ]);
    expect(m.grupos.map((g) => [g.rotulo, g.linhas.map((l) => l.numero)])).toEqual([
      ["Vencimento em 01/11/2026", ["A"]], ["Vencimento em 20/11/2026", ["B", "C", "X"]], ["Sem vencimento", ["SEM"]],
    ]);
    expect(m.grupos[1].subtotal).toEqual({ quantidade: 3, valor: 99930, recebido: 0, emAberto: 30 });
    expect(m.total).toEqual({ quantidade: 5, valor: 104950, recebido: 5000, emAberto: 50 });
    expect(m.titulo).toBe("Relação de contas a pagar");
    expect(m.colunas).toEqual({ pessoa: "Fornecedor", quitado: "Pago" });
    expect(m.avisos).toEqual([]);
  });

  it("o teto: avisa quantas entraram das que o filtro tem", () => {
    const m = modelo([conta("A")], { noFiltro: 2500 });
    expect(m.corte).toEqual({ mostradas: 1, noFiltro: 2500 });
    expect(m.avisos[0]).toBe("A relação mostra 1 das 2.500 contas do filtro (o limite do PDF).");
  });
});

describe("o PDF", () => {
  it("as colunas do pagar trocam só os títulos da pessoa e do quitado; o receber continua igual", () => {
    const pagar = colunasDaRelacao({ colunas: { pessoa: "Fornecedor", quitado: "Pago" } }).map((c) => c.titulo);
    expect(pagar).toEqual(["Número", "Fornecedor", "Descrição", "Categoria", "Situação", "Valor (R$)", "Pago (R$)", "Em aberto (R$)"]);
    expect(colunasDaRelacao({}).map((c) => c.titulo)).toEqual(["Número", "Cliente", "Descrição", "Categoria", "Situação", "Valor (R$)", "Recebido (R$)", "Em aberto (R$)"]);
  });

  it("desenha (abre no pdf-lib, folha deitada, título do pagar), mesmo com texto que a fonte não escreve", async () => {
    const { pdf, folhas } = await desenharRelacao(modelo([conta("A", { fornecedor: "Ar Gelado ❄ “Fictício” — Ltda" }), conta("B", { dataVencimento: null })]));
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBe(folhas);
    expect(doc.getTitle()).toBe("Relação de contas a pagar");
    expect(doc.getPage(0).getWidth()).toBeGreaterThan(doc.getPage(0).getHeight());
  });

  it("o receber monta o mesmo modelo de antes (o agrupamento comum não mudou nada)", () => {
    const m = montarRelacao({
      contas: [{ numero: "R1", descricao: "x", cliente: "C", status: "RENEGOCIADO", valor: 10, valorRecebido: 0, dataVencimento: dia("2026-11-01"), categoriaId: null, categoria: null }],
      categorias: [], empresa: "E", filtro: [], geradoEm: "", agora: AGORA,
    });
    expect(m.total.valor).toBe(0);
    expect(m.colunas).toBeUndefined();
    expect(m.avisos).toEqual(["A conta renegociada não soma no Valor: o saldo dela está na renegociação, que também está na relação."]);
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
