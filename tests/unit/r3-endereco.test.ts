/**
 * Teste de campo 05/12, R3 (1): o endereço não troca mais as maiúsculas de quem digitou ("C.E." virava "C.e.",
 * "Rua JM 24" virava "Rua Jm 24"). Desde a anotação 07/12 a correção de maiúsculas e minúsculas saiu de vez:
 * endereço, cidade e nome do local só aparam espaços, em CAPS, em minúsculas ou misto.
 */
import { describe, expect, it } from "vitest";
import { normalizarTexto, padronizarEndereco, padronizarNome } from "@/lib/texto/normalizar";
import { caixaEndereco } from "@/lib/texto/zod";
import { clienteSchema, tecnicoSchema, unidadeSchema } from "@/lib/validations";

describe("padronizarEndereco", () => {
  it("texto misto: fica como foi digitado", () => {
    expect(padronizarEndereco("C.E. Jardim América")).toBe("C.E. Jardim América");
    expect(padronizarEndereco("Rua JM 24")).toBe("Rua JM 24");
    expect(padronizarEndereco("Rod. BR-153, Km 12")).toBe("Rod. BR-153, Km 12");
    expect(padronizarEndereco("rua JM 24")).toBe("rua JM 24");
    expect(padronizarEndereco("Rua Das Flores")).toBe("Rua Das Flores");
  });

  it("todo em CAPS ou todo minúsculo: também fica como foi digitado", () => {
    expect(padronizarEndereco("RUA DAS FLORES, 123 - CENTRO")).toBe("RUA DAS FLORES, 123 - CENTRO");
    expect(padronizarEndereco("av. t-63, setor bueno, goiânia - go")).toBe("av. t-63, setor bueno, goiânia - go");
  });

  it("apara espaços e trata vazio", () => {
    expect(padronizarEndereco("  Rua   JM  24 ")).toBe("Rua JM 24");
    expect(padronizarEndereco("")).toBe("");
    expect(padronizarEndereco(null)).toBe("");
  });
});

describe("onde a regra vale", () => {
  it("normalizarTexto e caixaEndereco: cidade, endereço e nome ficam como digitados", () => {
    expect(normalizarTexto("Rua JM 24", "endereco")).toBe("Rua JM 24");
    expect(normalizarTexto("SENADOR CANEDO", "cidade")).toBe("SENADOR CANEDO");
    expect(padronizarNome("c.e. jardim")).toBe("c.e. jardim");
    expect(caixaEndereco(null)).toBeNull();
  });

  it("schemas do cliente, do local e do colaborador gravam o endereço como digitado", () => {
    const c = clienteSchema.parse({ nome: "Hospital Teste", tipoPessoa: "JURIDICA", cpfCnpj: "11.222.333/0001-81", endereco: "Rua JM 24", bairro: "C.E. Jardim", cidade: "Aparecida de Goiânia" });
    expect([c.endereco, c.bairro, c.cidade]).toEqual(["Rua JM 24", "C.E. Jardim", "Aparecida de Goiânia"]);
    const u = unidadeSchema.parse({ clienteId: "c1", nome: "C.E. Dom Pedro II", logradouro: "Rod. BR-153, Km 12", cidade: "SENADOR CANEDO" });
    expect([u.nome, u.logradouro, u.cidade]).toEqual(["C.E. Dom Pedro II", "Rod. BR-153, Km 12", "SENADOR CANEDO"]);
    const t = tecnicoSchema.shape.endereco.parse("Rua JM 24");
    expect(t).toBe("Rua JM 24");
  });
});
