/** O banco que recomeça a contagem a cada arquivo OFX: o mesmo identificador em linhas diferentes (lib/financeiro/ofx) */
import { describe, expect, it } from "vitest";
import { separarCodigoRepetido, type LinhaOfx } from "@/lib/financeiro/ofx";

const linha = (idBanco: string, data: string, valor: number, descricao = "PIX"): LinhaOfx => ({ idBanco, data, valor, descricao, documento: null });

describe("separarCodigoRepetido", () => {
  it("o mesmo código, dia e valor é a mesma linha, ainda que a descrição mude", () => {
    const l = [linha("1", "2027-02-03", 180, "PIX RECEBIDO"), linha("2", "2027-02-04", -5)];
    expect(separarCodigoRepetido(l, [linha("1", "2027-02-03", 180, "Pix"), linha("9", "2027-02-04", -5)])).toEqual(l);
  });
  it("o mesmo código em outro valor, outro dia ou outro sinal é outra linha, sempre com o mesmo código novo", () => {
    const naConta = [linha("1", "2027-02-03", 180)];
    const id = (l: LinhaOfx) => separarCodigoRepetido([l], naConta)[0].idBanco;
    expect(id(linha("1", "2027-02-03", 260))).toBe("1@2027-02-03:260.00");
    expect(id(linha("1", "2027-02-22", 180))).toBe("1@2027-02-22:180.00");
    expect(id(linha("1", "2027-02-03", -180))).toBe("1@2027-02-03:-180.00");
    expect(id(linha("1", "2027-02-22", 180))).toBe(id(linha("1", "2027-02-22", 180)));
  });
});
