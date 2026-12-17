/**
 * O documento do cliente no relatório (anotação do Edione, 17/12): só um CPF ou CNPJ de verdade aparece; "0", vazio ou
 * um número sem 11 nem 14 dígitos some, em vez de sair "CNPJ 0" ou "CPF/CNPJ" sem número.
 */
import { describe, expect, it } from "vitest";
import { documentoParaMostrar } from "@/lib/documento";

describe("documentoParaMostrar", () => {
  it("CNPJ e CPF formatados, gravados com ou sem máscara", () => {
    expect(documentoParaMostrar("33333333000133")).toEqual({ rotulo: "CNPJ", valor: "33.333.333/0001-33" });
    expect(documentoParaMostrar("33.333.333/0001-33")).toEqual({ rotulo: "CNPJ", valor: "33.333.333/0001-33" });
    expect(documentoParaMostrar("123.456.789-09")).toEqual({ rotulo: "CPF", valor: "123.456.789-09" });
  });

  it("sem documento de verdade: null (o campo some)", () => {
    for (const v of [null, undefined, "", "   ", "0", "00", "123", "1234567890123", "sem cnpj"]) expect(documentoParaMostrar(v)).toBeNull();
  });

  it("o tipo de pessoa não inventa documento", () => {
    expect(documentoParaMostrar("0", "JURIDICA")).toBeNull();
    expect(documentoParaMostrar(null, "FISICA")).toBeNull();
  });
});
