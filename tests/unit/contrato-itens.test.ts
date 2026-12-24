/**
 * Contratos (itens, 15/12): a regra pura dos itens de serviço do contrato (lib/contratos/itens.ts) — subtotal, desconto
 * em R$ e %, total líquido (o valor de cada cobrança, derivado), o item único do contrato de antes, a linha da medição
 * (o mesmo texto de antes no item único), o serviço da nota derivado e o reajuste distribuído pelos itens.
 */
import { describe, expect, it } from "vitest";
import {
  descontoGravavel, descricaoDaLinha, descricaoItemUnico, itensDaCobranca, problemaDoContratoSemValor, problemaDosItens, reajustarItens,
  servicoPrincipal, subtotalDoItem, totaisDoContrato, type ItemContrato,
} from "@/lib/contratos/itens";
import { descricaoItemContrato } from "@/lib/financeiro/contrato-previsao";
import { valorReajustado } from "@/lib/contratos/reajuste";

const item = (o: Partial<ItemContrato> = {}): ItemContrato => ({ servicoId: null, descricao: "Manutenção preventiva", quantidade: 1, valorUnitario: 100, ...o });

describe("totais do contrato", () => {
  it("subtotal = quantidade × valor unitário, em centavos", () => {
    expect(subtotalDoItem({ quantidade: 3, valorUnitario: 33.33 })).toBe(99.99);
    expect(subtotalDoItem({ quantidade: 1.5, valorUnitario: 10.01 })).toBe(15.02);
  });
  it("itens − desconto em R$ = total líquido", () => {
    const t = totaisDoContrato([item({ valorUnitario: 2000 }), item({ quantidade: 2, valorUnitario: 424.04 })], { tipo: "VALOR", valor: 100 });
    expect(t).toEqual({ itens: 2848.08, desconto: 100, liquido: 2748.08 });
  });
  it("desconto em % sobre a soma dos itens", () => {
    expect(totaisDoContrato([item({ valorUnitario: 1000 })], { tipo: "PERCENTUAL", valor: 10 })).toEqual({ itens: 1000, desconto: 100, liquido: 900 });
  });
  it("sem desconto, o líquido é a soma; desconto nunca passa da soma", () => {
    expect(totaisDoContrato([item()], { tipo: null, valor: null }).liquido).toBe(100);
    expect(totaisDoContrato([item()], { tipo: "VALOR", valor: 500 }).liquido).toBe(0);
  });
  it("o desconto gravado: sem valor, sem tipo", () => {
    expect(descontoGravavel({ tipo: "VALOR", valor: 0 })).toEqual({ descontoTipo: null, desconto: null });
    expect(descontoGravavel({ tipo: "PERCENTUAL", valor: 5 })).toEqual({ descontoTipo: "PERCENTUAL", desconto: 5 });
  });
});

describe("conferência dos itens", () => {
  it("descrição vazia, quantidade zero e valor negativo apontam a célula", () => {
    expect(problemaDosItens([item(), item({ descricao: " " })], { tipo: null, valor: null })?.campo).toBe("itens.1.descricao");
    expect(problemaDosItens([item({ quantidade: 0 })], { tipo: null, valor: null })?.campo).toBe("itens.0.quantidade");
    expect(problemaDosItens([item({ valorUnitario: -1 })], { tipo: null, valor: null })?.campo).toBe("itens.0.valorUnitario");
  });
  it("desconto acima de 100% ou acima da soma é recusado", () => {
    expect(problemaDosItens([item()], { tipo: "PERCENTUAL", valor: 101 })?.campo).toBe("desconto");
    expect(problemaDosItens([item()], { tipo: "VALOR", valor: 100.01 })?.campo).toBe("desconto");
    expect(problemaDosItens([item()], { tipo: "VALOR", valor: 100 })).toBeNull();
  });
});

describe("contrato de antes (sem item): o valor vira um item único, sem perder nada", () => {
  it("um item com o valor e o serviço da nota, com o texto de sempre", () => {
    expect(itensDaCobranca({ numero: "CT-7", valorMensal: "2848.08", servicoId: "s1", periodicidade: "MENSAL", itens: [] }))
      .toEqual([{ servicoId: "s1", descricao: "Contrato CT-7 — mensalidade", quantidade: 1, valorUnitario: 2848.08 }]);
    expect(descricaoItemUnico("CT-7", "TRIMESTRAL")).toBe("Contrato CT-7 — cobrança");
  });
  it("sem valor, sem item", () => {
    expect(itensDaCobranca({ numero: "CT-7", valorMensal: null })).toEqual([]);
  });
  it("com itens, valem os itens (o valor gravado não entra)", () => {
    const l = itensDaCobranca({ numero: "CT-7", valorMensal: 1, itens: [{ servicoId: "s2", descricao: "PMOC", quantidade: "2", valorUnitario: "50.5" }] });
    expect(l).toEqual([{ servicoId: "s2", descricao: "PMOC", quantidade: 2, valorUnitario: 50.5 }]);
  });
  it("a linha da medição do item único é exatamente o texto de antes (mensal, a cada N meses, período anterior)", () => {
    for (const c of [
      { numero: "CT-7", periodicidade: "MENSAL", nfseReferencia: "CORRENTE" },
      { numero: "CT-7", periodicidade: "TRIMESTRAL", nfseReferencia: "CORRENTE" },
      { numero: "CT-7", periodicidade: "MENSAL", nfseReferencia: "ANTERIOR" },
      { numero: "CT-7", periodicidade: "ANUAL", nfseReferencia: "ANTERIOR" },
    ]) {
      expect(descricaoDaLinha(c, descricaoItemUnico(c.numero, c.periodicidade), 2026, 4)).toBe(descricaoItemContrato(c, 2026, 4));
    }
  });
  it("o serviço da nota é o do 1º item que tem serviço", () => {
    expect(servicoPrincipal([item(), item({ servicoId: "s9" }), item({ servicoId: "s1" })])).toBe("s9");
    expect(servicoPrincipal([item()])).toBeNull();
  });
});

describe("reajuste com itens", () => {
  it("o percentual vai para cada item e o líquido bate com o valor sugerido", () => {
    const itens = [item({ valorUnitario: 333.33 }), item({ quantidade: 3, valorUnitario: 111.11 })];
    const atual = totaisDoContrato(itens, { tipo: null, valor: null }).liquido;
    const novo = valorReajustado(atual, 4.62);
    const r = reajustarItens(itens, { tipo: null, valor: null }, novo);
    expect(r.liquido).toBe(novo);
    expect(totaisDoContrato(r.itens, r.desconto).liquido).toBe(novo);
    expect(r.itens[1].valorUnitario).toBe(116.24);
  });
  it("o desconto em R$ sobe junto; o em % fica", () => {
    const r = reajustarItens([item({ valorUnitario: 1000 })], { tipo: "VALOR", valor: 100 }, valorReajustado(900, 10));
    expect(r.desconto).toEqual({ tipo: "VALOR", valor: 110 });
    expect(r.liquido).toBe(990);
    const p = reajustarItens([item({ valorUnitario: 1000 })], { tipo: "PERCENTUAL", valor: 10 }, valorReajustado(900, 10));
    expect(p.desconto).toEqual({ tipo: "PERCENTUAL", valor: 10 });
    expect(p.liquido).toBe(990);
  });
});

describe("contrato que cobra não fica sem o que cobrar", () => {
  const sem = { tipo: null, valor: null };
  const it0 = { servicoId: null, descricao: "Visita mensal", quantidade: 1, valorUnitario: 0 };
  it("Ativo sem item: o erro cai nos itens; os que não cobram passam", () => {
    expect(problemaDoContratoSemValor({ status: "ATIVO", itens: [], desconto: sem })?.campo).toBe("itens");
    for (const status of ["AGUARDANDO_ASSINATURA", "SUSPENSO", "ENCERRADO", "CANCELADO", "VENCIDO"]) {
      expect(problemaDoContratoSemValor({ status, itens: [], desconto: sem })).toBeNull();
    }
  });
  it("item a R$ 0,00 é o contrato sem cobrança; com o faturamento automático ligado, falta o valor", () => {
    expect(problemaDoContratoSemValor({ status: "ATIVO", itens: [it0], desconto: sem })).toBeNull();
    expect(problemaDoContratoSemValor({ status: "ATIVO", faturamentoAutomatico: true, itens: [{ ...it0, valorUnitario: 10 }, it0], desconto: sem })).toBeNull();
    expect(problemaDoContratoSemValor({ status: "ATIVO", faturamentoAutomatico: true, itens: [it0], desconto: sem })?.campo).toBe("itens.0.valorUnitario");
    expect(problemaDoContratoSemValor({ status: "ATIVO", faturamentoAutomatico: true, itens: [{ ...it0, valorUnitario: 10 }], desconto: { tipo: "PERCENTUAL", valor: 100 } })?.campo).toBe("desconto");
  });
});
