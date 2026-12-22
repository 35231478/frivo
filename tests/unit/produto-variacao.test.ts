/**
 * Frente F (item 6): variação de produto, regras puras.
 *  - combinações na ordem dos atributos e dos valores; sem atributo, nenhuma;
 *  - nome da variação: o do principal e os valores;
 *  - chave da combinação ignora acento, maiúsculas e espaço sobrando (casa a variação existente);
 *  - conferência: nome vazio, repetido, sem valor, valor repetido, mais de 3 atributos, mais de 100 combinações;
 *  - leitura segura do JSON gravado; GTIN da variação com o nome no erro;
 *  - o cadastro genérico de produto aceita o campo da seção (o formulário manda vazio ao criar) e nunca o grava.
 */
import { describe, expect, it } from "vitest";
import { CADASTROS } from "@/lib/cadastros/registro";
import {
  atributosGravados, chaveDaCombinacao, combinacoes, conferirAtributos, gtinDaVariacao, nomeDaVariacao, valoresGravados, variacoesSchema,
} from "@/lib/produtos/variacao";

const CAP = { nome: "Capacidade", valores: ["9.000", "12.000"] };
const VOLT = { nome: "Voltagem", valores: ["127 V", "220 V"] };

describe("variação de produto", () => {
  it("combinações e nomes", () => {
    const c = combinacoes([CAP, VOLT]);
    expect(c).toEqual([
      { Capacidade: "9.000", Voltagem: "127 V" }, { Capacidade: "9.000", Voltagem: "220 V" },
      { Capacidade: "12.000", Voltagem: "127 V" }, { Capacidade: "12.000", Voltagem: "220 V" },
    ]);
    expect(combinacoes([])).toEqual([]);
    expect(nomeDaVariacao("  Ar split  Inverter ", [CAP, VOLT], c[3])).toBe("Ar split Inverter · 12.000 · 220 V");
  });

  it("a chave casa com acento, maiúsculas e espaços diferentes", () => {
    const a = chaveDaCombinacao([{ nome: "Côr", valores: [] }], { "Côr": "Branco " });
    const b = chaveDaCombinacao([{ nome: "cor", valores: [] }], { cor: " branco" });
    expect(a).toBe(b);
    expect(a).not.toBe(chaveDaCombinacao([{ nome: "cor", valores: [] }], { cor: "preto" }));
  });

  it("conferência dos atributos", () => {
    expect(conferirAtributos([{ nome: " Capacidade ", valores: [" 9.000", "", "12.000 "] }])).toEqual({ atributos: [{ nome: "Capacidade", valores: ["9.000", "12.000"] }] });
    expect(conferirAtributos([{ nome: "", valores: ["a"] }]).erro).toMatch(/Dê um nome/);
    expect(conferirAtributos([CAP, { nome: "capacidade", valores: ["x"] }]).erro).toMatch(/repetido/);
    expect(conferirAtributos([{ nome: "Cor", valores: [] }]).erro).toMatch(/pelo menos um valor/);
    expect(conferirAtributos([{ nome: "Cor", valores: ["Branco", "branco"] }]).erro).toMatch(/"branco" está repetido/);
    expect(conferirAtributos([CAP, VOLT, { nome: "A", valores: ["1"] }, { nome: "B", valores: ["1"] }]).erro).toMatch(/No máximo 3/);
    const muitos = (n: string) => ({ nome: n, valores: Array.from({ length: 5 }, (_, i) => `${n}${i}`) });
    expect(conferirAtributos([muitos("A"), muitos("B"), muitos("C")]).erro).toMatch(/125 variações; o máximo é 100/);
    expect(conferirAtributos([]).atributos).toEqual([]);
  });

  it("JSON gravado lido com segurança", () => {
    expect(atributosGravados(null)).toEqual([]);
    expect(atributosGravados([{ nome: "Cor", valores: ["Branco", 2] }, "lixo", { valores: [] }])).toEqual([{ nome: "Cor", valores: ["Branco", "2"] }]);
    expect(valoresGravados({ Cor: "Branco", n: 3 })).toEqual({ Cor: "Branco", n: "3" });
    expect(valoresGravados(["x"])).toEqual({});
  });

  it("GTIN e preço", () => {
    expect(gtinDaVariacao("Ar · 9.000", "")).toEqual({ gtin: null });
    expect(gtinDaVariacao("Ar · 9.000", "7891234567895")).toEqual({ gtin: "7891234567895" });
    expect(gtinDaVariacao("Ar · 9.000", "123").erro).toMatch(/^Ar · 9.000: EAN inválido/);
    const p = variacoesSchema.parse({ atributos: [], variacoes: [{ chave: "k", valorPadrao: "3.290,50" }, { chave: "j", valorPadrao: "" }] });
    expect(p.variacoes.map((v) => v.valorPadrao)).toEqual([3290.5, null]);
    expect(variacoesSchema.safeParse({ atributos: [], variacoes: [{ chave: "k", valorPadrao: "-1" }] }).success).toBe(false);
  });

  it("o cadastro genérico aceita e descarta o campo das variações (criar produto novo não quebra)", () => {
    const { schemaCriar, schemaEditar } = CADASTROS.produtos;
    const criado = schemaCriar.safeParse({ nome: "Fluido R410A", variacaoAtributos: "" });
    expect(criado.success, JSON.stringify(criado.error?.issues)).toBe(true);
    expect(criado.data).not.toHaveProperty("variacaoAtributos", expect.anything());
    const editado = schemaEditar.safeParse({ variacaoAtributos: [{ nome: "Cor", valores: ["Branco"] }] });
    expect(editado.success).toBe(true);
    expect((editado.data as any).variacaoAtributos).toBeUndefined();
  });
});
