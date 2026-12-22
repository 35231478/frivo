/**
 * Cobrança C7 — as regras puras do "Pagar fatura": a fatura gravada no pagamento vale (e a inválida cai na regra da
 * data, como no C6); o esquema do corpo; o valor que cabe na fatura; a descrição; quando o botão aparece.
 */
import { describe, expect, it } from "vitest";
import {
  descricaoPagamentoFatura, erroDoValorDaFatura, faturasDoCartao, MSG_PAGAR_FATURA, pagarFaturaSchema, podePagarFatura, type MovimentoCartao,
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
  it("nada a pagar = já paga; acima do que falta = recusa com o que falta; até o que falta = ok", () => {
    expect(erroDoValorDaFatura({ aPagar: 0 }, 10, formatarMoeda)).toBe(MSG_PAGAR_FATURA.jaPaga);
    expect(erroDoValorDaFatura({ aPagar: 200.3 }, 200.31, formatarMoeda)).toBe(MSG_PAGAR_FATURA.passaDoValor(formatarMoeda(200.3)));
    expect(erroDoValorDaFatura({ aPagar: 200.3 }, 200.3, formatarMoeda)).toBeNull();
    expect(erroDoValorDaFatura({ aPagar: 0.1 + 0.2 }, 0.3, formatarMoeda)).toBeNull();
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
