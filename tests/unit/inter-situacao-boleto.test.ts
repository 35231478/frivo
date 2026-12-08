/**
 * Boleto do Inter — regras puras da situação no banco e do que o cliente vê no portal.
 */
import { describe, expect, it } from "vitest";
import { boletoParaOCliente, codigosDaConsulta, conferenciaDaSituacao, dataDoPagamento, situacaoDaConsulta } from "@/lib/financeiro/boleto-situacao";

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
    expect(codigosDaConsulta({ boleto: { nossoNumero: " 1 ", linhaDigitavel: "" } })).toEqual({ nossoNumero: "1", linhaDigitavel: null, codigoBarras: null });
  });
});

describe("portal: só o boleto que ainda vale", () => {
  const base = { boletoPdfUrl: null, boletoUrl: null, boletoLinhaDigitavel: "0779 1", boletoCodigoBarras: "0779", medicao: { boletoUrl: "https://fatura", boletoCodigoBarras: "MED" } };
  it("emitido: o código do banco", () => {
    expect(boletoParaOCliente({ ...base, boletoStatus: "EMITIDO" })).toEqual({ url: null, codigo: "0779 1" });
  });
  it("cancelado, vencido ou pago no banco: nenhum (nem o da fatura)", () => {
    for (const s of ["CANCELADO", "VENCIDO", "PAGO"]) expect(boletoParaOCliente({ ...base, boletoStatus: s })).toEqual({ url: null, codigo: null });
  });
  it("sem boleto do banco: o registrado na fatura", () => {
    expect(boletoParaOCliente({ ...base, boletoStatus: null, boletoLinhaDigitavel: null, boletoCodigoBarras: null })).toEqual({ url: "https://fatura", codigo: "MED" });
  });
});
