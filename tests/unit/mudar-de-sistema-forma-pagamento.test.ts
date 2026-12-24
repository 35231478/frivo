/**
 * Mudar de sistema: a forma de pagamento que só o sistema anterior tem ("Débito automático") não barra a planilha. O campo
 * é opcional: a linha entra sem ele, com aviso. A que está escrita errada continua dizendo as opções.
 */
import { describe, expect, it } from "vitest";
import { lerForma } from "@/lib/importacao/receitas";

const ler = (v: string | null) => { const erros: string[] = [], avisos: string[] = []; return [lerForma(v, "forma_de_pagamento", erros, avisos), erros, avisos]; };
describe("forma de pagamento da planilha", () => {
  it.each([["Boleto Bancário", "BOLETO"], ["Pix", "PIX"], ["PIX Cobrança", "PIX"], ["Depósito bancário", "TRANSFERENCIA"], ["Cartão de crédito via link", "CARTAO"], ["Cartão de débito", "CARTAO"]])("%s", (v, forma) => expect(ler(v)).toEqual([forma, [], []]));
  it.each(["Débito Automático", "DÉBITO EM CONTA", "Outros"])("%s fica em branco, com aviso", (v) => expect(ler(v)).toEqual([undefined, [], [`forma_de_pagamento: “${v}” não existe no Frivo e fica em branco.`]]));
  it("vazia não avisa; escrita errada é erro", () => {
    expect(ler(null)).toEqual([undefined, [], []]);
    expect(ler("Boelto")).toEqual([undefined, [expect.stringMatching(/“Boelto” não existe\. Opções válidas: Boleto/)], []]);
  });
});
