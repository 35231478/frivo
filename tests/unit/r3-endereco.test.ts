/**
 * Teste de campo 05/12, R3 (1): o endereço não troca mais as maiúsculas de quem digitou.
 * "C.E." virava "C.e." e "Rua JM 24" virava "Rua Jm 24". Agora a regra de endereço/cidade (e nome do local)
 * preserva siglas e o digitado; só conserta texto todo em CAPS ou todo minúsculo. Nada gravado muda.
 */
import { describe, expect, it } from "vitest";
import { normalizarTexto, padronizarEndereco, padronizarNome, SIGLAS_ENDERECO } from "@/lib/texto/normalizar";
import { caixaEndereco } from "@/lib/texto/zod";
import { normalizarPorTipo } from "@/lib/texto/limpeza";
import { clienteSchema, tecnicoSchema, unidadeSchema } from "@/lib/validations";

describe("padronizarEndereco", () => {
  it("texto misto: siglas e palavras com ponto ficam como foram digitadas", () => {
    expect(padronizarEndereco("C.E. Jardim América")).toBe("C.E. Jardim América");
    expect(padronizarEndereco("Rua JM 24")).toBe("Rua JM 24");
    expect(padronizarEndereco("Rod. BR-153, Km 12")).toBe("Rod. BR-153, Km 12");
    expect(padronizarEndereco("Qd. 5 Lt. 3, Setor Sul")).toBe("Qd. 5 Lt. 3, Setor Sul");
    expect(padronizarEndereco("Aparecida de Goiânia")).toBe("Aparecida de Goiânia");
    expect(padronizarEndereco("Rua 10 QD 5 LT 3")).toBe("Rua 10 QD 5 LT 3");
  });

  it("texto misto: a palavra toda minúscula só ganha a inicial (conector fica minúsculo)", () => {
    expect(padronizarEndereco("rua JM 24")).toBe("Rua JM 24");
    expect(padronizarEndereco("Rua Das Flores")).toBe("Rua das Flores");
    expect(padronizarEndereco("Rua 10 s/n")).toBe("Rua 10 S/N");
  });

  it("todo em CAPS: vira Nome Próprio, com siglas e iniciais preservadas", () => {
    expect(padronizarEndereco("RUA JM 24")).toBe("Rua JM 24");
    expect(padronizarEndereco("RODOVIA BR-153 KM 12")).toBe("Rodovia BR-153 Km 12");
    expect(padronizarEndereco("QD. 5 LT. 3")).toBe("Qd. 5 Lt. 3");
    expect(padronizarEndereco("C.E. DOM PEDRO II")).toBe("C.E. Dom Pedro II");
    expect(padronizarEndereco("SENADOR CANEDO - GO")).toBe("Senador Canedo - GO");
    expect(padronizarEndereco("APTO 24A BL. B")).toBe("Apto 24A Bl. B");
    expect(padronizarEndereco("RUA DAS FLORES, 123 - CENTRO")).toBe("Rua das Flores, 123 - Centro");
  });

  it("todo minúsculo: o mesmo conserto", () => {
    expect(padronizarEndereco("rua jm 24")).toBe("Rua JM 24");
    expect(padronizarEndereco("c.e. dom pedro")).toBe("C.E. Dom Pedro");
    expect(padronizarEndereco("av. t-63, setor bueno, goiânia - go")).toBe("Av. T-63, Setor Bueno, Goiânia - GO");
  });

  it("idempotente, apara espaços e trata vazio", () => {
    for (const s of ["RUA JM 24", "c.e. dom pedro", "Rod. BR-153, Km 12", "av. t-63, setor bueno"]) {
      expect(padronizarEndereco(padronizarEndereco(s))).toBe(padronizarEndereco(s));
    }
    expect(padronizarEndereco("  Rua   JM  24 ")).toBe("Rua JM 24");
    expect(padronizarEndereco("")).toBe("");
    expect(padronizarEndereco(null)).toBe("");
  });

  it("a lista de siglas é uma constante só (as abreviações com forma fixa)", () => {
    expect(SIGLAS_ENDERECO.get("GO")).toBe("GO");
    expect(SIGLAS_ENDERECO.get("QD")).toBe("Qd");
    expect(SIGLAS_ENDERECO.get("LT")).toBe("Lt");
  });
});

describe("onde a regra vale", () => {
  it("normalizarTexto: cidade e endereço usam a regra nova; nome continua Nome Próprio, mas sem estragar iniciais", () => {
    expect(normalizarTexto("Rua JM 24", "endereco")).toBe("Rua JM 24");
    expect(normalizarTexto("SENADOR CANEDO", "cidade")).toBe("Senador Canedo");
    expect(padronizarNome("C.E. DOM PEDRO")).toBe("C.E. Dom Pedro");
    expect(padronizarNome("c.e. jardim")).toBe("C.E. Jardim");
    expect(normalizarPorTipo("Rua JM 24", "endereco")).toBe("Rua JM 24");
    expect(caixaEndereco(null)).toBeNull();
  });

  it("schemas do cliente, do local e do colaborador gravam o endereço como digitado", () => {
    const c = clienteSchema.parse({ nome: "Hospital Teste", tipoPessoa: "JURIDICA", cpfCnpj: "11.222.333/0001-81", endereco: "Rua JM 24", bairro: "C.E. Jardim", cidade: "Aparecida de Goiânia" });
    expect([c.endereco, c.bairro, c.cidade]).toEqual(["Rua JM 24", "C.E. Jardim", "Aparecida de Goiânia"]);
    const u = unidadeSchema.parse({ clienteId: "c1", nome: "C.E. Dom Pedro II", logradouro: "Rod. BR-153, Km 12", cidade: "SENADOR CANEDO" });
    expect([u.nome, u.logradouro, u.cidade]).toEqual(["C.E. Dom Pedro II", "Rod. BR-153, Km 12", "Senador Canedo"]);
    const t = tecnicoSchema.shape.endereco.parse("Rua JM 24");
    expect(t).toBe("Rua JM 24");
  });

  it("número romano no endereço todo em CAPS fica em maiúsculas", () => {
    expect(padronizarEndereco("QUADRA IV")).toBe("Quadra IV");
    expect(padronizarEndereco("dom pedro ii")).toBe("Dom Pedro II");
  });
});
