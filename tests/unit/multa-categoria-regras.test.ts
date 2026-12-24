/** A categoria da multa de rescisão quando a empresa não tem "Multas recebidas": uma de receita que exista, com aviso. */
import { describe, expect, it } from "vitest";
import { avisoDaCategoriaDaMulta, escolherCategoriaDaMulta } from "@/lib/contratos/encerramento";

const c = (id: string, nome: string, codigo: string | null = null, tipo: string | null = "RECEITA") => ({ id, nome, codigo, tipo });
const SERV = c("serv", "Receitas de Serviços", "3.01.02"), PROD = c("prod", "Receita de Produtos", "3.01.01");

describe("categoria da multa de rescisão", () => {
  it("a de Multas recebidas vale primeiro, com ou sem acento e maiúsculas, e não avisa", () => {
    const e = escolherCategoriaDaMulta([SERV, c("m", "MULTAS RECEBIDAS")], "serv");
    expect(e).toEqual({ id: "m", nome: "MULTAS RECEBIDAS", propria: true });
    expect(avisoDaCategoriaDaMulta(e)).toBeNull();
  });
  it("sem ela: outra de multa, depois outras receitas, juros, a identificar, a do contrato e a primeira do plano", () => {
    const id = (cats: ReturnType<typeof c>[], doContrato?: string) => escolherCategoriaDaMulta(cats, doContrato)?.id;
    expect(id([SERV, c("mj", "Juros e multas"), c("o", "Outras Receitas")])).toBe("mj");
    expect(id([SERV, c("j", "Juros recebidos"), c("o", "Outras Receitas")])).toBe("o");
    expect(id([SERV, c("i", "Receitas a Identificar"), c("j", "Juros recebidos")])).toBe("j");
    expect(id([SERV, PROD], "serv")).toBe("serv");
    expect(id([SERV, PROD])).toBe("prod");
    expect(id([SERV, PROD], "de-outra-empresa")).toBe("prod");
  });
  it("categoria sem tipo só entra se for a do contrato: pode ser de despesa", () => {
    const semTipo = c("x", "Multas de trânsito", null, null);
    expect(escolherCategoriaDaMulta([semTipo])).toBeNull();
    expect(escolherCategoriaDaMulta([semTipo, SERV])?.id).toBe("serv");
    expect(escolherCategoriaDaMulta([semTipo], "x")?.id).toBe("x");
  });
  it("o aviso diz onde a multa entra", () => {
    expect(avisoDaCategoriaDaMulta(escolherCategoriaDaMulta([SERV]))).toBe("Sem a categoria “Multas recebidas”, a multa entra em “Receitas de Serviços”.");
    expect(avisoDaCategoriaDaMulta(null)).toBe("A empresa não tem categoria de receita: a multa entra sem categoria.");
  });
});
