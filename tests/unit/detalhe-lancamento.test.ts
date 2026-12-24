/**
 * Detalhe do lançamento (PR A), as regras puras (lib/financeiro/detalhe-lancamento): título, "Tipo de receita",
 * o endereço `?conta=`, o quadro "Valor em aberto × Valor recebido" e a dica do "Resumo do lançamento".
 */
import { describe, expect, it } from "vitest";
import {
  ROTULOS_LANCAMENTO, detalheDoEndereco, ehPainel, enderecoComDetalhe, enderecoComPainel, linhasDaDicaDoResumo, motivoEncargosRecebimento,
  quadroDeValores, tipoDeReceita, tituloDoDetalhe, totalDoRecebimento, motivoValorPagamento, corpoDoPagamento, movimentosDoPagar,
} from "@/lib/financeiro/detalhe-lancamento";
import { paraLembrar } from "@/lib/listagem/filtros-lembrados";

describe("título e rótulos", () => {
  it("conta: 'Detalhes da receita'/'Detalhes da despesa'; parcela: 'Detalhes da parcela n/N'", () => {
    expect(tituloDoDetalhe("receita", {})).toBe("Detalhes da receita");
    expect(tituloDoDetalhe("despesa", { parcelaNumero: null })).toBe("Detalhes da despesa");
    expect(tituloDoDetalhe("receita", { parcelaNumero: 2, parcelaTotal: 3 })).toBe("Detalhes da parcela 2/3");
  });

  it("receita × despesa (o mesmo painel serve o Contas a pagar no PR C)", () => {
    expect(ROTULOS_LANCAMENTO.receita.pessoa).toBe("Cliente");
    expect(ROTULOS_LANCAMENTO.despesa.pessoa).toBe("Fornecedor");
    expect(ROTULOS_LANCAMENTO.receita.secaoMovimento).toBe("Informações detalhadas do recebimento");
    expect(ROTULOS_LANCAMENTO.despesa.secaoMovimento).toBe("Informações detalhadas do pagamento");
    expect(ROTULOS_LANCAMENTO.receita.informar).toBe("Informar recebimento");
    expect(ROTULOS_LANCAMENTO.despesa.informar).toBe("Informar pagamento");
  });
});

describe("Tipo de receita (a origem da conta)", () => {
  it.each([
    [{ medicaoId: "m1", medicao: { avulsa: true }, ordens: [{}] }, "Ordem de serviço"],
    [{ medicaoId: "m1", medicao: { avulsa: true }, ordens: [] }, "Fatura"],
    [{ medicaoId: "m1", medicao: { avulsa: false } }, "Fatura"],
    [{ orcamentoId: "o1" }, "Orçamento"],
    [{ contratoId: "k1" }, "Contrato"],
    [{ projetoId: "ob1" }, "Obra"],
    [{ renegociacao: { id: "r1" } }, "Renegociação"],
    [{}, "Lançamento manual"],
  ])("%j → %s", (d, tipo) => {
    expect(tipoDeReceita(d)).toBe(tipo);
  });

  it("a origem que o servidor mandou vale (o GET do detalhe não manda os ids)", () => {
    expect(tipoDeReceita({ origem: "MEDICAO" })).toBe("Fatura");
    expect(tipoDeReceita({ origem: "CONTRATO" })).toBe("Contrato");
    expect(tipoDeReceita({ origem: "MANUAL" })).toBe("Lançamento manual");
  });
});

describe("o endereço ?conta=", () => {
  it("põe e tira só o conta: período, filtros, busca e página ficam", () => {
    const lista = "/financeiro/contas-receber?periodo=mes&mes=2026-11&q=manut&pagina=2";
    const aberto = enderecoComDetalhe(`http://localhost${lista}`, "cr1");
    expect(aberto).toBe(`${lista}&conta=cr1`);
    expect(enderecoComDetalhe(`http://localhost${aberto}`, null)).toBe(lista);
    expect(enderecoComDetalhe("http://localhost/ordens/os1#cobranca", "cr9")).toBe("/ordens/os1?conta=cr9#cobranca");
    expect(enderecoComDetalhe(`http://localhost${aberto}`, "cr2")).toBe(`${lista}&conta=cr2`);
  });

  it("lê a conta aberta", () => {
    expect(detalheDoEndereco("?q=x&conta=cr1")).toBe("cr1");
    expect(detalheDoEndereco("?q=x&conta=")).toBeNull();
    expect(detalheDoEndereco("")).toBeNull();
  });

  it("o filtro lembrado não guarda o conta (a lista passa conta como navegação)", () => {
    expect(paraLembrar("q=manut&pagina=3&conta=cr1", ["conta"])).toBe("q=manut");
  });
});

describe("quadro Valor em aberto × Valor recebido", () => {
  it("sem recebimento: o saldo em aberto; o recebido zerado", () => {
    const q = quadroDeValores({ saldo: 1500, recebimentos: [] });
    expect(q.aberto).toEqual({ parcelas: 1500, descontos: 0, juros: 0, multas: 0, tarifas: 0, total: 1500 });
    expect(q.recebido.total).toBe(0);
  });

  it("PR B: multa sai do jurosMulta (juros = jurosMulta − multa); tarifa abate o total, como o desconto", () => {
    const q = quadroDeValores({
      saldo: 0,
      recebimentos: [
        { valor: 1000, jurosMulta: 30, multa: 20, desconto: 15, tarifa: 3.5 },
        { valor: 500, jurosMulta: 0, desconto: 0, tarifa: 2 },
      ],
    });
    expect(q.recebido).toEqual({ parcelas: 1500, descontos: 15, juros: 10, multas: 20, tarifas: 5.5, total: 1509.5 });
  });

  it("recebimentos: parcelas, juros (o jurosMulta) e descontos; sem multa nem tarifa gravadas, 0,00; estornado não conta", () => {
    const q = quadroDeValores({
      saldo: 100.1,
      recebimentos: [
        { valor: 300.3, jurosMulta: 10.1, desconto: 0 },
        { valor: 99.6, jurosMulta: 0, desconto: 4.5 },
        { valor: 50, jurosMulta: 1, desconto: 0, estornadoEm: "2026-11-07T13:00:00.000Z" },
      ],
    });
    expect(q.aberto.total).toBe(100.1);
    expect(q.recebido).toEqual({ parcelas: 399.9, descontos: 4.5, juros: 10.1, multas: 0, tarifas: 0, total: 405.5 });
  });

  it("baixa antiga (recebida antes do histórico): o valor da conta entra inteiro", () => {
    expect(quadroDeValores({ saldo: 0, recebimentos: [], baixaAntiga: true, valor: 800 }).recebido.total).toBe(800);
  });
});

describe("Informar recebimento (PR B): encargos e total", () => {
  const zero = { juros: 0, multa: 0, desconto: 0, tarifa: 0 };
  it("Total Recebido = valor + juros + multa − desconto − tarifa, em centavos", () => {
    expect(totalDoRecebimento(1234.56, zero)).toBe(1234.56);
    expect(totalDoRecebimento(1234.56, { juros: 10, multa: 5.44, desconto: 20, tarifa: 3.5 })).toBe(1226.5);
    expect(totalDoRecebimento(0.1, { juros: 0.2, multa: 0, desconto: 0, tarifa: 0 })).toBe(0.3);
  });

  it("nenhum encargo negativo; desconto e tarifa não passam do que entra", () => {
    expect(motivoEncargosRecebimento(100, zero)).toBeNull();
    expect(motivoEncargosRecebimento(100, { ...zero, juros: -1 })).toBe("Juros, multa, desconto e tarifa não podem ser negativos. Informe zero ou mais.");
    expect(motivoEncargosRecebimento(100, { ...zero, tarifa: Number.NaN })).toBe("Juros, multa, desconto e tarifa não podem ser negativos. Informe zero ou mais.");
    expect(motivoEncargosRecebimento(100, { ...zero, juros: 5, desconto: 100, tarifa: 5 })).toBeNull(); // total 0 ainda fecha
    expect(motivoEncargosRecebimento(100, { ...zero, desconto: 100, tarifa: 0.01 })).toBe("Desconto e tarifa passam do valor recebido com juros e multa.");
  });
});

describe("o nível empilhado ?painel=", () => {
  it("põe e tira só o painel; o conta e o resto ficam", () => {
    const aberto = "/financeiro/contas-receber?q=x&conta=cr1";
    expect(enderecoComPainel(`http://localhost${aberto}`, "receber")).toBe(`${aberto}&painel=receber`);
    expect(enderecoComPainel(`http://localhost${aberto}&painel=receber`, null)).toBe(aberto);
  });

  it("só os painéis conhecidos valem: receber (PR B), editar (PR B2) e pagar (PR C)", () => {
    expect(ehPainel("receber")).toBe(true);
    expect(ehPainel("editar")).toBe(true);
    expect(ehPainel("pagar")).toBe(true);
    expect(ehPainel("qualquer")).toBe(false);
    expect(ehPainel(null)).toBe(false);
  });
});

describe("Informar pagamento (PR C): o pagar grava juros e multa juntos, só na quitação", () => {
  const sem = { juros: 0, multa: 0 };
  it("o Valor pago vai até o saldo; o que passa entra em Juros ou Multa", () => {
    expect(motivoValorPagamento(100, sem, 100)).toBeNull();
    expect(motivoValorPagamento(40, sem, 100)).toBeNull(); // parcial
    expect(motivoValorPagamento(100.01, sem, 100)).toBe("O valor pago passa do saldo (R$ 100,00). Lance a diferença em Juros ou Multa.");
  });
  it("juros ou multa só com o saldo inteiro (pagamento parcial com juros deixaria um saldo que não fecha)", () => {
    expect(motivoValorPagamento(100, { juros: 3, multa: 2 }, 100)).toBeNull();
    expect(motivoValorPagamento(99.99, { juros: 0, multa: 2 }, 100)).toBe("Juros e multa entram só no pagamento do saldo inteiro (R$ 100,00).");
  });
  it("o corpo do POST: o valor que saiu (com juros e multa) e a parte de juros e multa, em centavos exatos", () => {
    expect(corpoDoPagamento(100, sem)).toEqual({ valor: 100, jurosMulta: null, multa: 0, desconto: 0 });
    expect(corpoDoPagamento(100.1, { juros: 0.1, multa: 0.2 })).toEqual({ valor: 100.4, jurosMulta: 0.3, multa: 0.2, desconto: 0 });
  });
  it("no quadro, Parcelas é o que abateu a conta e Juros é a parte de juros (o valor gravado do pagar já tem os juros)", () => {
    const q = quadroDeValores({ saldo: 0, recebimentos: movimentosDoPagar([{ valor: 110, jurosMulta: 10 }, { valor: 50, jurosMulta: 0, estornadoEm: "2026-11-10" }]) });
    expect(q.recebido).toEqual({ parcelas: 100, descontos: 0, juros: 10, multas: 0, tarifas: 0, total: 110 });
  });
  it("PR D — desconto: só na quitação, nunca negativo, e o total pago fica acima de zero", () => {
    expect(motivoValorPagamento(100, { juros: 0, multa: 0, desconto: 7.5 }, 100)).toBeNull();
    expect(motivoValorPagamento(100, { juros: 2, multa: 1, desconto: 7.5 }, 100)).toBeNull();
    expect(motivoValorPagamento(60, { juros: 0, multa: 0, desconto: 7.5 }, 100)?.replace(/ /g, " ")).toBe("Juros, multa e desconto entram só no pagamento do saldo inteiro (R$ 100,00).");
    expect(motivoValorPagamento(100, { juros: 0, multa: 0, desconto: -1 }, 100)).toBe("Juros, multa e desconto não podem ser negativos. Informe zero ou mais.");
    expect(motivoValorPagamento(100, { juros: 0, multa: 0, desconto: 100 }, 100)).toBe("O desconto precisa ser menor que o valor pago com juros e multa.");
    expect(motivoValorPagamento(100, { juros: 5, multa: 0, desconto: 104.99 }, 100)).toBeNull();
  });
  it("PR D — o corpo do POST com desconto: sai do banco valor + juros + multa − desconto, em centavos exatos", () => {
    expect(corpoDoPagamento(100, { juros: 0, multa: 0, desconto: 7.5 })).toEqual({ valor: 92.5, jurosMulta: null, multa: 0, desconto: 7.5 });
    expect(corpoDoPagamento(1200, { juros: 10, multa: 2.5, desconto: 50 })).toEqual({ valor: 1162.5, jurosMulta: 12.5, multa: 2.5, desconto: 50 });
    expect(corpoDoPagamento(0.3, { juros: 0.1, multa: 0.2, desconto: 0.1 })).toEqual({ valor: 0.5, jurosMulta: 0.3, multa: 0.2, desconto: 0.1 });
  });
  it("PR D — no quadro, o desconto volta para Parcelas (abateu a conta) e aparece em Descontos; a multa sai dos Juros", () => {
    const q = quadroDeValores({ saldo: 0, recebimentos: movimentosDoPagar([{ valor: 112, jurosMulta: 15, multa: 4, desconto: 3 }]) });
    expect(q.recebido).toEqual({ parcelas: 100, descontos: 3, juros: 11, multas: 4, tarifas: 0, total: 112 });
  });
  it("o quadro do pagar não tem a linha das tarifas (o Conta Azul não tem tarifa no pagar)", () => {
    expect(ROTULOS_LANCAMENTO.despesa.tarifa).toBe(false);
    expect(ROTULOS_LANCAMENTO.receita.tarifa).toBe(true);
  });
});

describe("dica do Resumo do lançamento", () => {
  it("documento (origem · número, ou o número), categoria e cliente/fornecedor", () => {
    expect(linhasDaDicaDoResumo({ numero: "CR-2026-0042", origem: "Medição MED-2026-0007", categoria: "Serviços", pessoa: "Clínica Exemplo" })).toEqual([
      "Medição MED-2026-0007 · CR-2026-0042", "Categoria: Serviços", "Cliente: Clínica Exemplo",
    ]);
    expect(linhasDaDicaDoResumo({ numero: "CP-2026-0001", categoria: null, pessoa: "Fornecedor Exemplo" }, "despesa")).toEqual([
      "CP-2026-0001", "Categoria: Sem categoria", "Fornecedor: Fornecedor Exemplo",
    ]);
  });
});
