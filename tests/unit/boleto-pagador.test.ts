/** O pagador do boleto: o que falta no cadastro (nada inventado) e a recusa antes de qualquer chamada ao banco */
import { describe, expect, it, vi } from "vitest";
import { faltasDoPagador, textoFaltasDoPagador } from "@/lib/financeiro/boleto-situacao";

const carregar = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: { integracaoInter: { findUnique: carregar } } }));

const COMPLETO = { nome: "Hospital", cpfCnpj: "11.222.333/0001-81", cep: "74000-000", endereco: "Av. Goiás", cidade: "Goiânia", uf: "GO" };

describe("faltasDoPagador", () => {
  it("cadastro completo: nada falta (número e bairro são opcionais)", () => {
    expect(faltasDoPagador(COMPLETO)).toEqual([]);
    expect(faltasDoPagador({ ...COMPLETO, cpfCnpj: "123.456.789-09" })).toEqual([]);
  });

  it("diz cada dado que falta, na ordem do cadastro", () => {
    expect(faltasDoPagador({})).toEqual(["nome", "CPF ou CNPJ", "CEP", "endereço", "cidade", "UF"]);
    expect(faltasDoPagador({ ...COMPLETO, cep: "74000", endereco: "  ", uf: "Goiás" })).toEqual(["CEP", "endereço", "UF"]);
    expect(faltasDoPagador({ ...COMPLETO, cpfCnpj: "1234" })).toEqual(["CPF ou CNPJ"]);
  });

  it("a frase da recusa", () => {
    expect(textoFaltasDoPagador(["CEP", "UF"])).toBe("Complete o cadastro do cliente para emitir o boleto: CEP, UF.");
  });

  it("emitirBoletoInter recusa antes de ler a configuração e de chamar o banco", async () => {
    const { emitirBoletoInter } = await import("@/lib/inter-api");
    await expect(emitirBoletoInter("e1", {
      seuNumero: "1", valorNominal: 10, dataVencimento: "2026-12-20",
      pagador: { nome: "Hospital", cpfCnpj: "11222333000181", tipoPessoa: "JURIDICA" },
    } as any)).rejects.toThrow("Complete o cadastro do cliente para emitir o boleto: CEP, endereço, cidade, UF.");
    expect(carregar).not.toHaveBeenCalled();
  });
});
