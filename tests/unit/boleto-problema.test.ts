/**
 * Boletos com problema (lib/financeiro/boleto-problema): a regra da marca na linha. A condição do Prisma (filtro e
 * cartão) é conferida contra o PostgreSQL em boletos-problema-pg.test.ts.
 */
import { describe, expect, it } from "vitest";
import { problemaDoBoleto, TEXTO_PROBLEMA } from "@/lib/financeiro/boleto-problema";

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
