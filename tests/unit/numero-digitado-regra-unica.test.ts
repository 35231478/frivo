/** Caçada, 33ª volta: "1.500" é mil e quinhentos e "0.369" é 0,369 em todo campo (cada leitura tinha a sua regra). */
import { describe, expect, it } from "vitest";
import { numeroDigitado } from "@/lib/forms/erros";
import { lerNumeroBR } from "@/components/orcamento/itens-tabela";
import { lerNumero as daPlanilha } from "@/lib/projetos/planilha";
import { lerNumero as dasMedidas } from "@/lib/tecnico/medidas";
import { lerValor as daFolha } from "@/lib/folha/validacao";
import { valorDe as daArt } from "@/lib/arts/art";

describe.each([["numeroDigitado", numeroDigitado], ["orçamento", lerNumeroBR], ["planilha da obra", daPlanilha], ["medidas do técnico", dasMedidas], ["folha", daFolha]])("%s", (_n, ler) => {
  it.each([["1.500", 1500], ["1.500,50", 1500.5], ["1500,5", 1500.5], ["1500.50", 1500.5], ["0.369", 0.369], ["2,5", 2.5], ["1.234.567,89", 1234567.89]])("%s", (t, n) => expect(ler(t)).toBe(n));
});

it("valor da ART", () => {
  expect(["1.500", "1.500,50", "R$ 254,59", "254.59", "", "x"].map(daArt)).toEqual([1500, 1500.5, 254.59, 254.59, null, "invalido"]);
});

it("a vírgula solta no começo ou no fim não apaga o número", () => {
  expect([",5", "5,", "5.", "-,5", "", "abc"].map(numeroDigitado)).toEqual([0.5, 5, 5, -0.5, null, null]);
  expect([",5", "", "abc"].map(lerNumeroBR)).toEqual([0.5, 0, 0]);
});
