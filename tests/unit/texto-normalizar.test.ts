import { describe, it, expect } from "vitest";
import {
  padronizarNome, padronizarEmail, apararLinha, apararTextoLivre, normalizarTexto, normalizarOpcional,
} from "@/lib/texto/normalizar";

describe("padronizarNome — só apara espaços (anotação 07/12: sem correção de maiúsculas e minúsculas)", () => {
  it("o texto fica como foi digitado, em CAPS, em minúsculas ou misto", () => {
    expect(padronizarNome("TERMOFRIO ENGENHARIA E CLIMA LTDA")).toBe("TERMOFRIO ENGENHARIA E CLIMA LTDA");
    expect(padronizarNome("joão da silva")).toBe("joão da silva");
    expect(padronizarNome("jOãO dOs SaNtOs")).toBe("jOãO dOs SaNtOs");
    expect(padronizarNome("Júlia Compras QA")).toBe("Júlia Compras QA");
  });

  it("apara espaços das pontas e do meio", () => {
    expect(padronizarNome("  joão    silva  ")).toBe("joão silva");
  });

  it("vazio/nulo", () => {
    expect(padronizarNome("")).toBe("");
    expect(padronizarNome("   ")).toBe("");
    expect(padronizarNome(null)).toBe("");
    expect(padronizarNome(undefined)).toBe("");
  });

  it("idempotente (rodar de novo não muda)", () => {
    const uma = padronizarNome("  TERMOFRIO  engenharia ");
    expect(padronizarNome(uma)).toBe(uma);
  });
});

describe("padronizarEmail", () => {
  it("minúsculo + trim (sem espaços)", () => {
    expect(padronizarEmail("  JOAO@Example.COM ")).toBe("joao@example.com");
    expect(padronizarEmail("Contato @ Empresa.com.BR")).toBe("contato@empresa.com.br");
  });
  it("vazio/nulo", () => {
    expect(padronizarEmail("")).toBe("");
    expect(padronizarEmail(null)).toBe("");
  });
});

describe("apararLinha / apararTextoLivre", () => {
  it("apararLinha: pontas e duplicados no meio", () => {
    expect(apararLinha("  dois   espaços  ")).toBe("dois espaços");
  });

  it("texto livre: só apara, NÃO muda o casing e preserva quebras de linha", () => {
    const entrada = "  Cliente PEDIU   revisão\n\n  linha 2  ";
    const saida = apararTextoLivre(entrada);
    expect(saida).toBe("Cliente PEDIU revisão\n\nlinha 2");
    expect(saida).toContain("PEDIU"); // casing intacto
    expect(saida).toContain("\n\n");  // parágrafo preservado
  });
});

describe("normalizarTexto — despacho por tipo", () => {
  it("cada tipo usa a regra certa", () => {
    expect(normalizarTexto(" RUA DAS FLORES,  123 - CENTRO", "endereco")).toBe("RUA DAS FLORES, 123 - CENTRO");
    expect(normalizarTexto("GOIÂNIA ", "cidade")).toBe("GOIÂNIA");
    expect(normalizarTexto("A@B.COM", "email")).toBe("a@b.com");
    expect(normalizarTexto("GERENTE de  COMPRAS", "nome")).toBe("GERENTE de COMPRAS");
    expect(normalizarTexto("Texto  LIVRE  aqui", "livre")).toBe("Texto LIVRE aqui");
  });

  it("normalizarOpcional preserva nulo e devolve null quando sobra vazio", () => {
    expect(normalizarOpcional(null, "nome")).toBeNull();
    expect(normalizarOpcional(undefined, "nome")).toBeNull();
    expect(normalizarOpcional("   ", "nome")).toBeNull();
    expect(normalizarOpcional(" joão ", "nome")).toBe("joão");
  });
});
