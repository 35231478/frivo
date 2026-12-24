/**
 * C4, Inadimplentes como tela de trabalho: as regras puras. Atrasadas x Em andamento (cobrança depois do vencimento,
 * promessa que ainda não passou), as Resolvidas (recebida com atraso, perda, renegociada, só nos últimos 90 dias), o
 * lembrete do cliente e as planilhas.
 */
import { gerarCsv } from "@/lib/folha/planilha";
import { linhasDoCsv, type RelatorioTabela } from "@/lib/relatorios/tabela";
import { describe, expect, it } from "vitest";
import {
  analisarInadimplentes, analisarResolvidas, andamentoDaParcela, contarAbas, tabelaResolvidas, ehAbaInadimplentes, filtrarInadimplentes,
  filtrarResolvidas, hrefInformarRecebimento, mensagemLembreteCliente, type ContaInadimplencia, type ContaResolvidaBruta,
} from "@/lib/financeiro/inadimplentes";

const csvDe = (r: RelatorioTabela) => gerarCsv(linhasDoCsv(r)).slice(1).trimEnd().split("\r\n");
/** 11/12/2026, meio-dia em Brasília */
const AGORA = new Date("2026-12-11T15:00:00.000Z");
const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const brl = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;

describe("Em andamento: a cobrança já começou", () => {
  it("cobrança registrada no dia do vencimento ou depois conta; a de antes (lembrete) não", () => {
    expect(andamentoDaParcela({ vencimento: "2026-12-01", ultimaCobrancaEm: new Date("2026-11-28T13:00:00Z") }, AGORA)).toBeNull();
    expect(andamentoDaParcela({ vencimento: "2026-12-01", ultimaCobrancaEm: new Date("2026-12-01T13:00:00Z") }, AGORA))
      .toEqual({ tipo: "COBRADA", em: "2026-12-01", texto: "Cobrada em 01/12/2026" });
    // 01h UTC do dia 02 ainda é dia 01 em Brasília: é o dia do vencimento
    expect(andamentoDaParcela({ vencimento: "2026-12-02", ultimaCobrancaEm: new Date("2026-12-02T01:00:00Z") }, AGORA)).toBeNull();
  });

  it("promessa de pagamento conta enquanto não passa; passou, volta para Atrasadas; a promessa explica antes da cobrança", () => {
    expect(andamentoDaParcela({ vencimento: "2026-12-01", previsaoRecebimento: d("2026-12-15") }, AGORA))
      .toEqual({ tipo: "PROMESSA", em: "2026-12-15", texto: "Prometeu pagar em 15/12/2026" });
    expect(andamentoDaParcela({ vencimento: "2026-12-01", previsaoRecebimento: d("2026-12-11") }, AGORA)?.tipo).toBe("PROMESSA");
    expect(andamentoDaParcela({ vencimento: "2026-12-01", previsaoRecebimento: d("2026-12-10") }, AGORA)).toBeNull();
    expect(andamentoDaParcela({ vencimento: "2026-12-01", previsaoRecebimento: d("2026-12-20"), ultimaCobrancaEm: new Date("2026-12-05T13:00:00Z") }, AGORA)?.tipo).toBe("PROMESSA");
    expect(andamentoDaParcela({ vencimento: "2026-12-01", previsaoRecebimento: d("2026-12-09"), ultimaCobrancaEm: new Date("2026-12-05T13:00:00Z") }, AGORA)?.tipo).toBe("COBRADA");
  });

  it("as abas separam as parcelas (o cliente aparece nas duas com as dele); o resumo continua com todas", () => {
    const conta = (id: string, dados: Partial<ContaInadimplencia>): ContaInadimplencia => ({
      id, numero: id.toUpperCase(), descricao: `Serviço ${id}`, status: "A_RECEBER", valor: 1000, valorRecebido: 0,
      dataVencimento: d("2026-12-01"), clienteId: "a", clienteNome: "Alfa", ...dados,
    });
    const a = analisarInadimplentes([
      conta("cr-1", {}),
      conta("cr-2", { ultimaCobrancaEm: new Date("2026-12-03T12:00:00Z"), valor: 400 }),
      conta("cr-3", { clienteId: "b", clienteNome: "Beta", previsaoRecebimento: d("2026-12-20"), clienteWhatsapp: "11999990000", clienteEmail: "b@x.test" }),
    ], AGORA);
    expect(a.total).toBe(2400);
    expect(contarAbas(a)).toEqual({ atrasadas: 1, andamento: 2 });
    expect(filtrarInadimplentes(a, { aba: "atrasadas" }).map((c) => [c.clienteId, c.parcelas.map((p) => p.id), c.total])).toEqual([["a", ["cr-1"], 1000]]);
    expect(filtrarInadimplentes(a, { aba: "andamento" }).map((c) => [c.clienteId, c.parcelas.map((p) => p.id)])).toEqual([["b", ["cr-3"]], ["a", ["cr-2"]]]);
    expect(filtrarInadimplentes(a, {}).flatMap((c) => c.parcelas)).toHaveLength(3);
    const beta = a.clientes.find((c) => c.clienteId === "b")!;
    expect([beta.whatsapp, beta.email]).toEqual(["11999990000", "b@x.test"]);
    expect(ehAbaInadimplentes("andamento")).toBe(true);
    expect(ehAbaInadimplentes("x")).toBe(false);
  });
});

describe("Resolvidas", () => {
  const base = (id: string, dados: Partial<ContaResolvidaBruta>): ContaResolvidaBruta => ({
    id, numero: id.toUpperCase(), descricao: "Serviço", status: "RECEBIDO", clienteId: "a", clienteNome: "Alfa",
    valor: 1000, valorRecebido: 1000, dataVencimento: d("2026-11-01"), ...dados,
  });

  it("só o que estava vencido quando foi resolvido, nos últimos 90 dias; a mais recente primeiro; o valor do que se resolveu", () => {
    const r = analisarResolvidas([
      base("em-dia", { dataRecebimento: d("2026-11-01") }),
      base("atrasada", { dataRecebimento: d("2026-11-11") }),
      base("perda", { status: "PERDA", valorRecebido: 300, valorPerda: 700, perdaEm: new Date("2026-12-05T18:00:00Z") }),
      base("reneg", { status: "RENEGOCIADO", valorRecebido: 200, renegociadaEm: new Date("2026-12-08T12:00:00Z") }),
      base("velha", { dataVencimento: d("2026-06-01"), dataRecebimento: d("2026-09-01") }),
      base("noventa", { dataVencimento: d("2026-08-01"), dataRecebimento: d("2026-09-12") }),
      base("sem-data", { status: "PERDA" }),
    ], AGORA);
    expect(r.map((c) => [c.id, c.como, c.resolvidaEm, c.dias, c.valor])).toEqual([
      ["reneg", "RENEGOCIADA", "2026-12-08", 37, 800],
      ["perda", "PERDA", "2026-12-05", 34, 700],
      ["atrasada", "RECEBIDA", "2026-11-11", 10, 1000],
      ["noventa", "RECEBIDA", "2026-09-12", 42, 1000],
    ]);
    expect(filtrarResolvidas(r, "pérda").map((c) => c.id)).toEqual(["perda"]);
    expect(filtrarResolvidas(r, "alfa")).toHaveLength(4);
    const csv = csvDe(tabelaResolvidas(r, [], "2026-12-11"));
    expect(csv[0]).toBe("Cliente;Número;Descrição;Vencimento;Resolvida em;Como;Dias de atraso;Valor");
    expect(csv[1]).toBe("Alfa;RENEG;Serviço;01/11/2026;08/12/2026;Renegociada;37;800,00");
    expect(csv.at(-1)).toBe(`Total;;${r.length} contas;;;;;${(r.reduce((t, c) => t + Math.round(c.valor * 100), 0) / 100).toFixed(2).replace(".", ",")}`);
  });
});

describe("Lembrete do cliente", () => {
  const p = (numero: string, saldo: number, vencimento: string, descricao = "Manutenção") => ({ numero, saldo, vencimento, descricao });

  it("uma conta: o que, quanto e quando venceu; a chave PIX e quem cobra", () => {
    expect(mensagemLembreteCliente({ parcelas: [p("CR-1", 1500, "2026-12-01")], formatar: brl, pix: "12.345.678/0001-90", empresa: "Polar" })).toBe([
      "Olá.", "", "Consta em aberto a cobrança abaixo, já vencida:", "", "- Manutenção (CR-1): R$ 1500,00, venceu em 01/12/2026",
      "", "Chave PIX: 12.345.678/0001-90", "", "Se o pagamento já foi feito, desconsidere esta mensagem.", "", "Polar",
    ].join("\n"));
  });

  it("com boleto em aberto, vai o link dele, e a chave Pix só para a conta sem boleto", () => {
    const com = { ...p("CR-1", 1000, "2026-11-01"), linkBoleto: "https://x/boleto/a" }, sem = p("CR-2", 250.5, "2026-12-01", "Peças");
    const so = mensagemLembreteCliente({ parcelas: [com], formatar: brl, pix: "chave@x.com" });
    expect(so).toContain("venceu em 01/11/2026\n  Boleto: https://x/boleto/a");
    expect(so).not.toContain("Chave PIX");
    expect(mensagemLembreteCliente({ parcelas: [com, sem], formatar: brl, pix: "chave@x.com" })).toContain("Chave PIX (contas sem boleto): chave@x.com");
    expect(mensagemLembreteCliente({ parcelas: [sem], formatar: brl, pix: "chave@x.com" })).toContain("\nChave PIX: chave@x.com");
  });
  it("várias: todas e o total; sem PIX nem empresa, sem essas linhas", () => {
    const m = mensagemLembreteCliente({ parcelas: [p("CR-1", 1000, "2026-11-01"), p("CR-2", 250.5, "2026-12-01", "Peças")], formatar: brl });
    expect(m).toContain("Constam em aberto as 2 cobranças abaixo, já vencidas:");
    expect(m).toContain("- Peças (CR-2): R$ 250,50, venceu em 01/12/2026");
    expect(m).toContain("Total em aberto: R$ 1250,50");
    expect(m).not.toContain("PIX");
    expect(m.endsWith("Se o pagamento já foi feito, desconsidere esta mensagem.")).toBe(true);
  });

  it("Informar recebimento abre o painel da conta", () => {
    expect(hrefInformarRecebimento("cr 1")).toBe("/financeiro/contas-receber?conta=cr%201&painel=receber");
  });
});
