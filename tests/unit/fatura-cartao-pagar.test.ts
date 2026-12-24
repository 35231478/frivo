/**
 * Cobrança C7 — as regras puras do "Pagar fatura": a fatura gravada no pagamento vale (e a inválida cai na regra da
 * data, como no C6); o esquema do corpo; o valor que cabe na fatura; a descrição; quando o botão aparece.
 */
import { describe, expect, it } from "vitest";
import {
  descricaoPagamentoFatura, creditoDoPagamento, erroDoValorDaFatura, faturasDoCartao, MSG_PAGAR_FATURA, pagarFaturaSchema, podePagarFatura, type MovimentoCartao,
} from "@/lib/financeiro/fatura-cartao";
import { formatarMoeda } from "@/lib/utils";

const D = { diaFechamento: 5, diaVencimento: 12 };
const mov = (id: string, dia: string, valor: number, o: Partial<MovimentoCartao> = {}): MovimentoCartao => ({
  id, origem: "PAGAMENTO", tipo: "SAIDA", dia, valor, descricao: `Compra ${id}`, nome: "Posto Sol", numero: id, href: "", categoriaId: null, parcela: null, ...o,
});
const pag = (id: string, dia: string, valor: number, faturaMes?: string | null) =>
  mov(id, dia, valor, { origem: "TRANSFERENCIA", tipo: "ENTRADA", nome: "Inter PJ", faturaMes });

describe("a fatura do pagamento", () => {
  const compras = [mov("a", "2026-12-20", 100), mov("b", "2027-01-06", 80)];
  const porMes = (ms: MovimentoCartao[]) => Object.fromEntries(faturasDoCartao(ms, D, "2027-01-20").map((f) => [f.mes, f.pago]));

  it("sem a fatura gravada: a que fechou por último até o dia (C6); com ela: a escolhida", () => {
    expect(porMes([...compras, pag("p", "2027-01-19", 30)])).toMatchObject({ "2027-01": 30, "2027-02": 0 });
    expect(porMes([...compras, pag("p", "2027-01-19", 30, "2027-02")])).toMatchObject({ "2027-01": 0, "2027-02": 30 });
  });

  it("fatura gravada inválida é ignorada (vale a data)", () => {
    expect(porMes([...compras, pag("p", "2027-01-19", 30, "2027-13")])).toMatchObject({ "2027-01": 30 });
    expect(porMes([...compras, pag("p", "2027-01-19", 30, "")])).toMatchObject({ "2027-01": 30 });
  });

  it("pagar uma fatura antiga depois de outra fechar: o pagamento fica nela", () => {
    const f = faturasDoCartao([...compras, pag("p", "2027-02-08", 100, "2027-01")], D, "2027-02-08");
    expect(f.find((x) => x.mes === "2027-01")).toMatchObject({ pago: 100, situacao: "PAGA" });
    expect(f.find((x) => x.mes === "2027-02")).toMatchObject({ pago: 0, situacao: "FECHADA" });
  });
});

describe("o corpo do Pagar fatura", () => {
  const ok = { mes: "2027-01", contaOrigemId: "cc", data: "2027-01-20", valor: "123.456" };
  it("arredonda o valor e aceita o corpo certo", () => {
    expect(pagarFaturaSchema.parse(ok)).toEqual({ mes: "2027-01", contaOrigemId: "cc", data: "2027-01-20", valor: 123.46 });
  });
  it("mês, conta, data e valor com as mensagens", () => {
    const erro = (o: object) => pagarFaturaSchema.safeParse({ ...ok, ...o }).error?.issues[0]?.message;
    expect(erro({ mes: "2027-1" })).toBe(MSG_PAGAR_FATURA.mes);
    expect(erro({ mes: "2027-00" })).toBe(MSG_PAGAR_FATURA.mes);
    expect(erro({ contaOrigemId: " " })).toBe(MSG_PAGAR_FATURA.origem);
    expect(erro({ data: "20/01/2027" })).toBe(MSG_PAGAR_FATURA.data);
    expect(erro({ valor: 0 })).toBe(MSG_PAGAR_FATURA.valor);
    expect(erro({ valor: 0.004 })).toBe(MSG_PAGAR_FATURA.valor);
    expect(erro({ valor: "abc" })).toBe(MSG_PAGAR_FATURA.valor);
  });
});

describe("o valor que cabe na fatura e o botão", () => {
  it("nada a pagar = já paga; com o que pagar, qualquer valor (acima do que falta vira crédito no cartão)", () => {
    expect(erroDoValorDaFatura({ aPagar: 0 })).toBe(MSG_PAGAR_FATURA.jaPaga);
    expect(erroDoValorDaFatura({ aPagar: 200.3 })).toBeNull();
    expect(creditoDoPagamento({ aPagar: 200.3 }, 200.31)).toBe(0.01);
    expect(creditoDoPagamento({ aPagar: 200.3 }, 250)).toBe(49.7);
    expect(creditoDoPagamento({ aPagar: 200.3 }, 200.3)).toBe(0);
    expect(creditoDoPagamento({ aPagar: 0.1 + 0.2 }, 0.3)).toBe(0);
    expect(creditoDoPagamento({ aPagar: 200.3 }, null)).toBe(0);
    expect(MSG_PAGAR_FATURA.credito(formatarMoeda(49.7))).toMatch(/^R\$\s49,70 a mais ficam de crédito no cartão e abatem a próxima fatura\.$/);
  });
  it("o botão aparece só com valor a pagar", () => {
    expect(podePagarFatura({ aPagar: 0.01 })).toBe(true);
    expect(podePagarFatura({ aPagar: 0 })).toBe(false);
  });
  it("a descrição: o mês da fatura e o cartão", () => {
    expect(descricaoPagamentoFatura("2027-02", "Visa Empresa")).toBe("Pagamento da fatura fev/2027 — Visa Empresa");
    expect(descricaoPagamentoFatura("2027-02", "x".repeat(300))).toHaveLength(200);
  });
});

describe("respostas do Edione: o que se paga a mais vira crédito no cartão", () => {
  const pag = (id: string, dia: string, valor: number, faturaMes: string) => mov(id, dia, valor, { origem: "TRANSFERENCIA", tipo: "ENTRADA", faturaMes });
  const HOJE = "2027-03-20";
  const por = (fs: ReturnType<typeof faturasDoCartao>) => Object.fromEntries(fs.map((f) => [f.mes, f]));

  it("o excedente passa para a próxima fatura e abate o que falta; o que sobra segue adiante", () => {
    // jan: 100 de compras, pago 150 (50 de crédito); fev: 30 de compras (o crédito cobre; sobram 20); mar: 80 (falta 60)
    const f = por(faturasDoCartao([
      mov("a", "2026-12-20", 100), pag("pa", "2027-01-10", 150, "2027-01"),
      mov("b", "2027-01-20", 30),
      mov("c", "2027-02-20", 80),
    ], D, HOJE));
    expect(f["2027-01"]).toMatchObject({ total: 100, pago: 150, creditoAnterior: 0, aPagar: 0, credito: 50, situacao: "PAGA" });
    expect(f["2027-02"]).toMatchObject({ total: 30, pago: 0, creditoAnterior: 50, aPagar: 0, credito: 20, situacao: "PAGA" });
    expect(f["2027-03"]).toMatchObject({ total: 80, pago: 0, creditoAnterior: 20, aPagar: 60, credito: 0 });
  });

  it("crédito que cobre só parte: Paga em parte, com o que falta já abatido", () => {
    const f = por(faturasDoCartao([mov("a", "2026-12-20", 100), pag("pa", "2027-01-10", 120, "2027-01"), mov("b", "2027-01-20", 50)], D, "2027-02-10"));
    expect(f["2027-02"]).toMatchObject({ creditoAnterior: 20, aPagar: 30, credito: 0, situacao: "PAGA_PARCIAL" });
  });

  it("estornos acima das compras também ficam de crédito (o cartão deve à empresa); sem excedente, nada muda", () => {
    const f = por(faturasDoCartao([mov("e", "2026-12-20", 40, { tipo: "ENTRADA" }), mov("b", "2027-01-20", 100)], D, "2027-02-10"));
    expect(f["2027-01"]).toMatchObject({ total: -40, aPagar: 0, credito: 40 });
    expect(f["2027-02"]).toMatchObject({ creditoAnterior: 40, aPagar: 60 });
    const g = por(faturasDoCartao([mov("a", "2026-12-20", 100), pag("pa", "2027-01-10", 100, "2027-01"), mov("b", "2027-01-20", 50)], D, "2027-02-10"));
    expect(g["2027-01"]).toMatchObject({ credito: 0 });
    expect(g["2027-02"]).toMatchObject({ creditoAnterior: 0, aPagar: 50 });
  });

  it("o limite corta as antigas depois de levar o crédito delas", () => {
    // Em 20/03 a aberta já é abr; com limite 2 ficam abr e mar, e mar recebe o crédito de jan (que passou por fev)
    const fs = faturasDoCartao([mov("a", "2026-12-20", 100), pag("pa", "2027-01-10", 150, "2027-01"), mov("c", "2027-02-20", 80)], D, HOJE, 2);
    expect(fs.map((f) => f.mes)).toEqual(["2027-04", "2027-03"]);
    expect(fs[1]).toMatchObject({ creditoAnterior: 50, aPagar: 30 });
  });
});
