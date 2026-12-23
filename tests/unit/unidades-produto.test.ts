/** Unidades do produto (prova das funções, linha 98): a lista do cadastro e a unidade escrita na nota do fornecedor */
import { describe, expect, it } from "vitest";
import { UNIDADES_PRODUTO, unidadeDaNota } from "@/lib/estoque/unidades";
import { CADASTROS } from "@/lib/cadastros/registro";
import { UNIDADES_PRODUTO as DA_PLANILHA } from "@/lib/importacao/entidades";

describe("unidades do produto", () => {
  it("sem código repetido e com até 10 caracteres; o cadastro e a planilha usam a mesma lista", () => {
    const codigos = UNIDADES_PRODUTO.map((u) => u.value);
    expect(new Set(codigos).size).toBe(codigos.length);
    expect(codigos.every((c) => c.length <= 10 && c === c.toLowerCase())).toBe(true);
    for (const c of ["un", "kg", "m", "m2", "cx", "rl", "l", "par", "cil", "br"]) expect(codigos).toContain(c);
    const campo = (k: string) => CADASTROS.produtos.campos.find((c) => c.key === k)?.opcoes;
    expect(campo("unidade")).toEqual(UNIDADES_PRODUTO);
    expect(campo("unidadeUso")!.slice(1)).toEqual(UNIDADES_PRODUTO);
    expect(DA_PLANILHA.map((u) => u.valor)).toEqual(codigos);
  });
  it("a nota escreve de vários jeitos; o código do cadastro é um só", () => {
    expect(["UN", "Und.", "PÇ", "PC", "ROLO", "rl", "CX", "Caixa", "MT", "M²", "KG", "Galão"].map(unidadeDaNota)).toEqual(["un", "un", "un", "un", "rl", "rl", "cx", "cx", "m", "m2", "kg", "gl"]);
  });
  it("sem correspondência certa, fica como veio", () => {
    expect(unidadeDaNota("LT")).toBe("LT"); // lata ou litro
    expect(unidadeDaNota("TAMBOR200LITROS")).toBe("TAMBOR200L");
    expect([unidadeDaNota(""), unidadeDaNota(null)]).toEqual(["un", "un"]);
  });
  it("a busca de produtos acha pela marca", () => { expect(CADASTROS.produtos.busca).toContain("fabricante"); });
});
