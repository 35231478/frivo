/**
 * Boletos com problema (lib/financeiro/boleto-problema): a regra da marca na linha. A condição do Prisma (filtro e
 * cartão) é conferida contra o PostgreSQL em boletos-problema-pg.test.ts.
 */
import { describe, expect, it } from "vitest";
import { problemaDoBoleto, TEXTO_PROBLEMA, partesDoBoletoPago, TEXTO_PAGO_A_MENOR, textoDoProblema } from "@/lib/financeiro/boleto-problema";

const agora = new Date("2026-12-16T15:00:00.000Z");
const base = { status: "A_RECEBER", boletoStatus: "EMITIDO", boletoLinhaDigitavel: "0779...", boletoCodigoBarras: "0779", boletoEmitidoEm: "2026-12-16T10:00:00.000Z", recebimentos: [] };

describe("problemaDoBoleto", () => {
  it("emitido com linha digitável, ou sem linha há menos de 1 h: sem problema", () => {
    expect(problemaDoBoleto(base, agora)).toBeNull();
    expect(problemaDoBoleto({ ...base, boletoLinhaDigitavel: null, boletoCodigoBarras: null, boletoEmitidoEm: "2026-12-16T14:30:00.000Z" }, agora)).toBeNull();
  });
  it("emitido sem linha digitável há mais de 1 h", () => {
    expect(problemaDoBoleto({ ...base, boletoLinhaDigitavel: null, boletoCodigoBarras: null }, agora)).toBe("SEM_CODIGO");
  });
  it("pago no banco: conta em aberto = sem baixa; recebida só à mão = pode ter pago duas vezes; recebida pelo boleto = ok", () => {
    expect(problemaDoBoleto({ ...base, boletoStatus: "PAGO", status: "ATRASADO" }, agora)).toBe("PAGO_SEM_BAIXA");
    expect(problemaDoBoleto({ ...base, boletoStatus: "PAGO", status: "RECEBIDO", recebimentos: [{ origem: "MANUAL" }] }, agora)).toBe("PAGO_EM_DOBRO");
    expect(problemaDoBoleto({ ...base, boletoStatus: "PAGO", status: "RECEBIDO", recebimentos: [{ origem: "BOLETO" }] }, agora)).toBeNull();
    // A baixa antiga (antes dos recebimentos): sem registro para comparar, não acusa
    expect(problemaDoBoleto({ ...base, boletoStatus: "PAGO", status: "RECEBIDO", recebimentos: [] }, agora)).toBeNull();
  });
  it("pago a menor: no Itaú entra só o que veio e o resto fica em aberto; a mais é juros e multa; o Inter não muda", () => {
    expect(partesDoBoletoPago("ITAU", 340.44, 300)).toEqual({ valor: 300, jurosMulta: 0, desconto: 0 });
    expect(partesDoBoletoPago("ITAU", 1000, 1026.66)).toEqual({ valor: 1000, jurosMulta: 26.66, desconto: 0 });
    expect(partesDoBoletoPago("ITAU", 700, 700)).toEqual({ valor: 700, jurosMulta: 0, desconto: 0 });
    expect(partesDoBoletoPago("ITAU", 700, null)).toEqual({ valor: 700, jurosMulta: 0, desconto: 0 });
    // Desconto combinado na emissão: até ele, quita; abaixo dele, falta dinheiro
    expect(partesDoBoletoPago("ITAU", 340.44, 320.44, 20)).toEqual({ valor: 340.44, jurosMulta: 0, desconto: 20 });
    expect(partesDoBoletoPago("ITAU", 340.44, 300, 20)).toEqual({ valor: 300, jurosMulta: 0, desconto: 0 });
    expect(partesDoBoletoPago("INTER", 340.44, 300)).toEqual({ valor: 340.44, jurosMulta: 0, desconto: 40.44 });
  });
  it("a marca da linha diz que falta uma parte, e não que a conta não baixou", () => {
    const c = { ...base, boletoStatus: "PAGO" };
    expect(textoDoProblema({ ...c, recebimentos: [{ origem: "BOLETO" }] }, "PAGO_SEM_BAIXA")).toBe(TEXTO_PAGO_A_MENOR);
    expect(textoDoProblema(c, "PAGO_SEM_BAIXA")).toBe(TEXTO_PROBLEMA.PAGO_SEM_BAIXA);
    expect(textoDoProblema(c, "VENCIDO")).toBe(TEXTO_PROBLEMA.VENCIDO);
  });
  it("recebida por fora (Pix, dinheiro) com o boleto ainda valendo: o cliente consegue pagar de novo", () => {
    expect(problemaDoBoleto({ ...base, status: "RECEBIDO", recebimentos: [{ origem: "MANUAL" }] }, agora)).toBe("RECEBIDO_POR_FORA");
    expect(problemaDoBoleto({ ...base, status: "RECEBIDO", recebimentos: [{ origem: "MANUAL" }], boletoLinhaDigitavel: null, boletoCodigoBarras: null }, agora)).toBe("RECEBIDO_POR_FORA");
    expect(problemaDoBoleto({ ...base, status: "RECEBIDO", recebimentos: [{ origem: "BOLETO" }] }, agora)).toBeNull();
    expect(problemaDoBoleto({ ...base, status: "RECEBIDO", recebimentos: [{ origem: "MANUAL" }], boletoStatus: "CANCELADO" }, agora)).toBeNull();
  });
  it("pago no banco com a conta cancelada, renegociada ou em perda: o dinheiro entrou e nenhuma conta mostra", () => {
    for (const status of ["CANCELADO", "RENEGOCIADO", "PERDA"]) {
      expect(problemaDoBoleto({ ...base, boletoStatus: "PAGO", status }, agora)).toBe("PAGO_ENCERRADA");
      expect(problemaDoBoleto({ ...base, boletoStatus: "CANCELADO", status }, agora)).toBeNull();
    }
    expect(TEXTO_PROBLEMA.PAGO_ENCERRADA.length).toBeLessThan(110);
  });
  it("vencido no banco com a conta em aberto: falta a segunda via; cancelado à mão não é problema", () => {
    expect(problemaDoBoleto({ ...base, boletoStatus: "VENCIDO" }, agora)).toBe("VENCIDO");
    expect(problemaDoBoleto({ ...base, boletoStatus: "VENCIDO", status: "CANCELADO" }, agora)).toBeNull();
    expect(problemaDoBoleto({ ...base, boletoStatus: "CANCELADO" }, agora)).toBeNull();
  });
});
