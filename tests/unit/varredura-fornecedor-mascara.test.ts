/**
 * VF-14 (varredura do financeiro): no formulário do fornecedor, o CNPJ e o telefone gravados apareciam só com os números
 * ("11222333000181", "62988887777"). Agora aparecem com a máscara, como na lista; 0800 e +55 ficam como foram digitados.
 */
import { describe, expect, it } from "vitest";
import { CADASTROS, telefoneParaMostrar } from "@/lib/cadastros/registro";

describe("VF-14: máscara do CNPJ e do telefone no formulário do fornecedor", () => {
  const campo = (key: string) => CADASTROS.fornecedores.campos.find((c) => c.key === key)!;

  it("o CNPJ e o CPF gravados aparecem com a máscara; o resto fica como está", () => {
    expect(campo("documento").formatar!("11222333000181")).toBe("11.222.333/0001-81");
    expect(campo("documento").formatar!("12345678909")).toBe("123.456.789-09");
    expect(campo("documento").formatar!("123")).toBe("123");
  });

  it("o telefone com DDD aparece com a máscara; 0800, +55 e texto ficam como foram digitados", () => {
    expect(campo("telefone").formatar).toBe(telefoneParaMostrar);
    expect(telefoneParaMostrar("62988887777")).toBe("(62) 98888-7777");
    expect(telefoneParaMostrar("6232221100")).toBe("(62) 3222-1100");
    expect(telefoneParaMostrar("(62) 98888-7777")).toBe("(62) 98888-7777");
    expect(telefoneParaMostrar("0800 123 4567")).toBe("0800 123 4567");
    expect(telefoneParaMostrar("+55 62 98888-7777")).toBe("+55 62 98888-7777");
    expect(telefoneParaMostrar("62 98888-7777 ramal 2")).toBe("62 98888-7777 ramal 2");
    expect(telefoneParaMostrar("98888777")).toBe("98888777");
  });
});
