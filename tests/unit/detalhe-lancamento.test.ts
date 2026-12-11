/**
 * Detalhe do lançamento (PR A), as regras puras (lib/financeiro/detalhe-lancamento): título, "Tipo de receita",
 * o endereço `?conta=`, o quadro "Valor em aberto × Valor recebido" e a dica do "Resumo do lançamento".
 */
import { describe, expect, it } from "vitest";
import {
  ROTULOS_LANCAMENTO, detalheDoEndereco, enderecoComDetalhe, linhasDaDicaDoResumo, quadroDeValores, tipoDeReceita, tituloDoDetalhe,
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
    [{ medicaoId: "m1", medicao: { avulsa: false } }, "Medição"],
    [{ orcamentoId: "o1" }, "Orçamento"],
    [{ contratoId: "k1" }, "Contrato"],
    [{ projetoId: "ob1" }, "Obra"],
    [{ renegociacao: { id: "r1" } }, "Renegociação"],
    [{}, "Lançamento manual"],
  ])("%j → %s", (d, tipo) => {
    expect(tipoDeReceita(d)).toBe(tipo);
  });

  it("a origem que o servidor mandou vale (o GET do detalhe não manda os ids)", () => {
    expect(tipoDeReceita({ origem: "MEDICAO" })).toBe("Medição");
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

  it("recebimentos: parcelas, juros (o jurosMulta) e descontos; multas e tarifas 0,00 até o PR B; estornado não conta", () => {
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
