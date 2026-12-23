/**
 * Análise de inadimplentes (docs/financeiro/relatorios.md): as vencidas em aberto por cliente, com os dias de atraso,
 * as faixas, o filtro da tela e a planilha. A régua de "vencida" é a do card "Vencidos" do Contas a receber.
 */
import { gerarCsv } from "@/lib/folha/planilha";
import { linhasDoCsv, type RelatorioTabela } from "@/lib/relatorios/tabela";
import { describe, expect, it } from "vitest";
import {
  analisarInadimplentes, tabelaInadimplentes, ehFaixaAtraso, faixaDoAtraso, filtrarInadimplentes, hrefVencidasDoCliente,
  type ContaInadimplencia,
} from "@/lib/financeiro/inadimplentes";

const csvDe = (r: RelatorioTabela) => gerarCsv(linhasDoCsv(r)).slice(1).trimEnd().split("\r\n");
/** "Agora": 11/12/2026, meio-dia em Brasília */
const AGORA = new Date("2026-12-11T15:00:00.000Z");
const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const conta = (id: string, dados: Partial<ContaInadimplencia>): ContaInadimplencia => ({
  id, numero: id.toUpperCase(), descricao: `Serviço ${id}`, status: "A_RECEBER", valor: 1000, valorRecebido: 0,
  dataVencimento: d("2026-12-01"), clienteId: "a", clienteNome: "Alfa Hospital", ...dados,
});

const CONTAS = [
  conta("cr-1", {}), // Alfa, 10 dias, 1.000
  conta("cr-2", { status: "ATRASADO", valor: 500, valorRecebido: 200, dataVencimento: d("2026-10-01") }), // Alfa, 71 dias, falta 300
  conta("cr-3", { clienteId: "b", clienteNome: "Beta; Shopping", valor: 2000, dataVencimento: d("2026-08-01"), descricao: "Manutenção; agosto" }), // 132 dias
  conta("cr-4", { clienteId: "b", clienteNome: "Beta; Shopping", dataVencimento: d("2026-12-11") }), // vence hoje: fora
  conta("cr-5", { clienteId: "c", clienteNome: "Gama", status: "PREVISTO", dataVencimento: d("2026-11-01") }), // previsão: fora
  conta("cr-6", { clienteId: "c", clienteNome: "Gama", status: "RECEBIDO", valorRecebido: 1000, dataVencimento: d("2026-11-01") }),
  conta("cr-7", { clienteId: "d", clienteNome: "Délta Ômega", valor: 700, dataVencimento: d("2026-11-10") }), // 31 dias
  conta("cr-8", { clienteId: "c", clienteNome: "Gama", valor: 100, valorRecebido: 100, dataVencimento: d("2026-11-01") }), // sem saldo
  conta("cr-9", { clienteId: "c", clienteNome: "Gama", dataVencimento: null }),
  conta("cr-10", { clienteId: "c", clienteNome: "Gama", status: "PERDA", dataVencimento: d("2026-06-01") }),
  conta("cr-11", { clienteId: "c", clienteNome: "Gama", status: "RENEGOCIADO", dataVencimento: d("2026-06-01") }),
  conta("cr-12", { clienteId: "c", clienteNome: "Gama", status: "CANCELADO", dataVencimento: d("2026-06-01") }),
  conta("cr-13", { dataVencimento: d("2026-12-20") }), // a vencer
];

describe("As faixas de atraso", () => {
  it("1 a 30, 31 a 60, 61 a 90 e mais de 90 dias", () => {
    expect([1, 30, 31, 60, 61, 90, 91, 400].map(faixaDoAtraso)).toEqual(["ate30", "ate30", "ate60", "ate60", "ate90", "ate90", "mais90", "mais90"]);
    expect(ehFaixaAtraso("ate60")).toBe(true);
    expect(ehFaixaAtraso("x")).toBe(false);
    expect(ehFaixaAtraso(undefined)).toBe(false);
  });
});

describe("A análise", () => {
  const a = analisarInadimplentes(CONTAS, AGORA);

  it("só a vencida liberada com saldo: sem a de hoje, a a vencer, a previsão, a recebida, a perda, a renegociada e a cancelada", () => {
    expect(a.clientes.flatMap((c) => c.parcelas.map((p) => p.id)).sort()).toEqual(["cr-1", "cr-2", "cr-3", "cr-7"]);
    expect(a.parcelas).toBe(4);
  });

  it("o valor é o saldo: a recebida em parte entra só com o que falta", () => {
    const p = a.clientes.flatMap((c) => c.parcelas).find((x) => x.id === "cr-2")!;
    expect(p.saldo).toBe(300);
  });

  it("por cliente, quem mais deve primeiro; a conta mais antiga primeiro; o maior atraso e a parte do total", () => {
    expect(a.clientes.map((c) => [c.nome, c.total, c.maiorAtraso, c.percentual])).toEqual([
      ["Beta; Shopping", 2000, 132, 50],
      ["Alfa Hospital", 1300, 71, 32.5],
      ["Délta Ômega", 700, 31, 17.5],
    ]);
    expect(a.clientes[1].parcelas.map((p) => [p.id, p.dias, p.vencimento])).toEqual([["cr-2", 71, "2026-10-01"], ["cr-1", 10, "2026-12-01"]]);
    expect(a.total).toBe(4000);
  });

  it("as faixas somam o saldo e contam as contas", () => {
    expect(a.faixas.map((f) => [f.id, f.rotulo, f.valor, f.parcelas])).toEqual([
      ["ate30", "1 a 30 dias", 1000, 1], ["ate60", "31 a 60 dias", 700, 1], ["ate90", "61 a 90 dias", 300, 1], ["mais90", "Mais de 90 dias", 2000, 1],
    ]);
  });

  it("o atraso médio é pesado pelo saldo", () => {
    // (1000·10 + 300·71 + 2000·132 + 700·31) / 4000 = 79,25
    expect(a.atrasoMedio).toBe(79);
  });

  it("sem vencidas: tudo zero", () => {
    const vazia = analisarInadimplentes([conta("x", { dataVencimento: d("2027-01-01") })], AGORA);
    expect(vazia).toMatchObject({ total: 0, parcelas: 0, clientes: [], atrasoMedio: 0 });
    expect(vazia.faixas.every((f) => f.valor === 0 && f.parcelas === 0)).toBe(true);
  });

  it("vencimento em texto (o que chega do servidor) vale igual", () => {
    const b = analisarInadimplentes([conta("t", { dataVencimento: "2026-12-10T00:00:00.000Z" })], AGORA);
    expect(b.clientes[0].parcelas[0]).toMatchObject({ dias: 1, vencimento: "2026-12-10", faixa: "ate30" });
  });
});

describe("O filtro da tela", () => {
  const a = analisarInadimplentes(CONTAS, AGORA);

  it("a faixa deixa só as contas dela; o total e a parte de cada cliente passam a ser os do filtro", () => {
    const r = filtrarInadimplentes(a, { faixa: "ate30" });
    expect(r.map((c) => [c.nome, c.total, c.maiorAtraso, c.percentual, c.parcelas.map((p) => p.id)])).toEqual([["Alfa Hospital", 1000, 10, 100, ["cr-1"]]]);
  });

  it("a busca acha pelo cliente (sem acento), pelo número e pela descrição", () => {
    expect(filtrarInadimplentes(a, { busca: "omega" }).map((c) => c.nome)).toEqual(["Délta Ômega"]);
    expect(filtrarInadimplentes(a, { busca: "CR-2" }).map((c) => [c.nome, c.parcelas.map((p) => p.id)])).toEqual([["Alfa Hospital", ["cr-2"]]]);
    expect(filtrarInadimplentes(a, { busca: "agosto" }).map((c) => c.nome)).toEqual(["Beta; Shopping"]);
    expect(filtrarInadimplentes(a, { busca: "beta", faixa: "ate30" })).toEqual([]);
  });

  it("sem filtro, a lista inteira", () => {
    expect(filtrarInadimplentes(a, {}).map((c) => c.clienteId)).toEqual(["b", "a", "d"]);
  });
});

describe("Os destinos e a planilha", () => {
  it("o cliente abre as vencidas dele no Contas a receber, em todo o período", () => {
    expect(hrefVencidasDoCliente("c 1")).toBe("/financeiro/contas-receber?clienteId=c%201&card=VENCIDO&periodo=todos");
  });

  it("uma linha por conta, com ';' entre aspas e a vírgula decimal; o total no fim", () => {
    const linhas = csvDe(tabelaInadimplentes(analisarInadimplentes(CONTAS, AGORA).clientes, [], "2026-12-11"));
    expect(linhas[0]).toBe("Cliente;Número;Descrição;Vencimento;Dias de atraso;Faixa;Saldo em aberto");
    expect(linhas.slice(1)).toEqual([
      '"Beta; Shopping";CR-3;"Manutenção; agosto";01/08/2026;132;Mais de 90 dias;2000,00',
      "Alfa Hospital;CR-2;Serviço cr-2;01/10/2026;71;61 a 90 dias;300,00",
      "Alfa Hospital;CR-1;Serviço cr-1;01/12/2026;10;1 a 30 dias;1000,00",
      "Délta Ômega;CR-7;Serviço cr-7;10/11/2026;31;31 a 60 dias;700,00",
      // Os totais da tela também no arquivo: o geral e o de cada faixa, na ordem dos cartões
      "Total;;4 parcelas;;;;4000,00",
      "Total 1 a 30 dias;;1 parcela;;;1 a 30 dias;1000,00",
      "Total 31 a 60 dias;;1 parcela;;;31 a 60 dias;700,00",
      "Total 61 a 90 dias;;1 parcela;;;61 a 90 dias;300,00",
      "Total Mais de 90 dias;;1 parcela;;;Mais de 90 dias;2000,00",
    ]);
  });
});
