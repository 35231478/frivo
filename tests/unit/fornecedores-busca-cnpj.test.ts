/**
 * Varredura do Financeiro (16/12, 2.9): a busca de Fornecedores pelo CNPJ formatado ("11.222.333/0001-81") não achava o
 * fornecedor, porque o CNPJ é gravado só com dígitos. Agora a busca tenta também o número sem pontuação.
 */
import { describe, expect, it } from "vitest";
import { CADASTROS, whereCadastro } from "@/lib/cadastros/registro";

const ou = (q: string) => whereCadastro(CADASTROS.fornecedores, "e1", { ativo: "todos", q }).OR ?? [];

describe("Fornecedores: busca pelo CNPJ/CPF", () => {
  it("CNPJ com pontuação acha o gravado só com dígitos", () => {
    expect(ou("11.222.333/0001-81")).toContainEqual({ documento: { contains: "11222333000181" } });
  });
  it("CPF com pontuação e pedaço do CNPJ também", () => {
    expect(ou("123.456.789-09")).toContainEqual({ documento: { contains: "12345678909" } });
    expect(ou("11.222")).toContainEqual({ documento: { contains: "11222" } });
  });
  it("só dígitos continua como antes; texto não vira busca por documento", () => {
    expect(ou("11222333000181")).toContainEqual({ documento: { contains: "11222333000181", mode: "insensitive" } });
    expect(ou("Refrigeração Sul").filter((c) => "documento" in c && !("mode" in (c as any).documento))).toEqual([]);
  });
  it("outros cadastros não ganham a busca por documento", () => {
    const or = whereCadastro(CADASTROS.cargos, "e1", { ativo: "todos", q: "11.222.333/0001-81" }).OR ?? [];
    expect(JSON.stringify(or)).not.toContain("11222333000181");
  });
});
