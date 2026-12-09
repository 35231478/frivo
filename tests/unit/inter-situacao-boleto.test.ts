/**
 * Boleto do Inter — regras puras da situação no banco e do que o cliente vê no portal.
 */
import { describe, expect, it } from "vitest";
import {
  boletoParaOCliente, codigosDaConsulta, conferenciaDaSituacao, dataDoPagamento, dinheiroDoRecebimento, partesDoRecebimento, situacaoDaConsulta, valorRecebidoDaConsulta,
} from "@/lib/financeiro/boleto-situacao";

describe("situação do Inter", () => {
  it("traduz a situação da Cobrança v3", () => {
    expect(["RECEBIDO", "MARCADO_RECEBIDO", "pago"].map(conferenciaDaSituacao)).toEqual(["PAGO", "PAGO", "PAGO"]);
    expect(conferenciaDaSituacao("CANCELADO")).toBe("CANCELADO");
    expect(conferenciaDaSituacao("EXPIRADO")).toBe("VENCIDO");
    expect(["A_RECEBER", "ATRASADO", "EM_PROCESSAMENTO"].map(conferenciaDaSituacao)).toEqual(["EM_ABERTO", "EM_ABERTO", "EM_ABERTO"]);
    expect([null, "", "FALHA_EMISSAO"].map(conferenciaDaSituacao)).toEqual(["DESCONHECIDA", "DESCONHECIDA", "DESCONHECIDA"]);
    expect(situacaoDaConsulta({ cobranca: { situacao: "recebido" } })).toBe("RECEBIDO");
    expect(situacaoDaConsulta({})).toBe("");
  });

  it("data do pagamento: a do banco; sem ela, a reserva", () => {
    const reserva = new Date("2026-11-15T15:00:00Z");
    expect(dataDoPagamento({ cobranca: { dataSituacao: "2026-11-12" } }, reserva).toISOString().slice(0, 10)).toBe("2026-11-12");
    expect(dataDoPagamento({ cobranca: { dataSituacao: "xx" } }, reserva)).toBe(reserva);
    expect(dataDoPagamento({}, reserva)).toBe(reserva);
  });

  it("códigos: vazio vira null", () => {
    expect(codigosDaConsulta({ boleto: { nossoNumero: " 1 ", linhaDigitavel: "" } })).toEqual({ nossoNumero: "1", linhaDigitavel: null, codigoBarras: null, pixCopiaECola: null });
  });

  it("códigos: o Pix do boleto vem em pix.pixCopiaECola", () => {
    expect(codigosDaConsulta({ boleto: { linhaDigitavel: "0779" }, pix: { txid: "T1", pixCopiaECola: " 00020101PIX " } }).pixCopiaECola).toBe("00020101PIX");
  });

  it("data do pagamento: também a data e hora da situação", () => {
    expect(dataDoPagamento({ cobranca: { dataHoraSituacao: "2026-11-12T10:00:00Z" } }, new Date()).toISOString().slice(0, 10)).toBe("2026-11-12");
  });

  it("valor recebido no banco: número ou texto; sem valor, null", () => {
    expect(valorRecebidoDaConsulta({ cobranca: { valorTotalRecebido: 1021.5 } })).toBe(1021.5);
    expect(valorRecebidoDaConsulta({ cobranca: { valorTotalRecebido: "480.00" } })).toBe(480);
    expect(valorRecebidoDaConsulta({ cobranca: { valorTotalRecebido: 0 } })).toBeNull();
    expect(valorRecebidoDaConsulta({ cobranca: {} })).toBeNull();
  });

  it("partes do recebimento: a conta quita pelo saldo; a mais é juros e multa, a menos é desconto", () => {
    expect(partesDoRecebimento(1000, 1021.5)).toEqual({ valor: 1000, jurosMulta: 21.5, desconto: 0 });
    expect(partesDoRecebimento(500, 480)).toEqual({ valor: 500, jurosMulta: 0, desconto: 20 });
    expect(partesDoRecebimento(300, 300)).toEqual({ valor: 300, jurosMulta: 0, desconto: 0 });
    expect(partesDoRecebimento(300, null)).toEqual({ valor: 300, jurosMulta: 0, desconto: 0 });
    expect(partesDoRecebimento(0.3, 0.1)).toEqual({ valor: 0.3, jurosMulta: 0, desconto: 0.2 });
  });

  it("dinheiro do recebimento: valor + juros e multa - desconto", () => {
    expect(dinheiroDoRecebimento({ valor: "1000", jurosMulta: "21.5", desconto: "0" })).toBe(1021.5);
    expect(dinheiroDoRecebimento({ valor: 500, desconto: 20 })).toBe(480);
    expect(dinheiroDoRecebimento({ valor: 100 })).toBe(100);
  });
});

describe("portal: só o boleto que ainda vale", () => {
  const base = { boletoPdfUrl: null, boletoUrl: null, boletoLinhaDigitavel: "0779 1", boletoCodigoBarras: "0779", boletoPixCopiaECola: "00020101PIX", medicao: { boletoUrl: "https://fatura", boletoCodigoBarras: "MED" } };
  it("emitido: o código e o Pix do banco", () => {
    expect(boletoParaOCliente({ ...base, boletoStatus: "EMITIDO" })).toEqual({ url: null, codigo: "0779 1", pix: "00020101PIX" });
    expect(boletoParaOCliente({ ...base, boletoStatus: "EMITIDO", boletoPixCopiaECola: null }).pix).toBeNull();
  });
  it("cancelado, vencido ou pago no banco: nenhum (nem o da fatura, nem o Pix)", () => {
    for (const s of ["CANCELADO", "VENCIDO", "PAGO"]) expect(boletoParaOCliente({ ...base, boletoStatus: s })).toEqual({ url: null, codigo: null, pix: null });
  });
  it("sem boleto do banco: o registrado na fatura", () => {
    expect(boletoParaOCliente({ ...base, boletoStatus: null, boletoLinhaDigitavel: null, boletoCodigoBarras: null })).toEqual({ url: "https://fatura", codigo: "MED", pix: null });
  });
});
