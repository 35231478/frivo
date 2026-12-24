// @vitest-environment happy-dom
/** A ficha do cliente no papel (/clientes/[id]/ficha): o "Imprimir" de Mais opções. Só o cadastro, nas seções da tela. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FichaImpressa } from "@/components/clientes/ficha-impressa";
import { tituloDaFicha } from "@/lib/clientes/ficha";

const cliente = { nome: "Mercado Exemplo Ltda", nomeFantasia: "Mercado Exemplo", tipoPessoa: "JURIDICA", cpfCnpj: "12345678000195", telefone: "6532221111", celular: null, email: "compras@exemplo.example.com", endereco: "Avenida Brasil", numero: "500", bairro: "Jardim", cidade: "Várzea Grande", estado: "MT", cep: "78100000" };
const local = (nome: string, x: object = {}) => ({ id: nome, nome, logradouro: "Rua A", numero: "1", cidade: "Cuiabá", estado: "MT", cep: "78000000", ...x });
const ver = (x: object = {}) => {
  document.body.innerHTML = renderToStaticMarkup(createElement(FichaImpressa, { cliente, locais: [], contatos: [], obras: [], ...x }));
  return (id: string) => document.querySelector(`[data-ficha-secao="${id}"]`);
};

describe("ficha do cliente impressa", () => {
  it("telefone e e-mail do cadastro saem na identificação e o CEP sai com o hífen", () => {
    const secao = ver();
    expect(secao("identificacao")!.textContent).toContain("(65) 3222-1111");
    expect(secao("identificacao")!.textContent).toContain("compras@exemplo.example.com");
    expect(secao("identificacao")!.textContent).not.toContain("Celular");
    expect(secao("endereco")!.textContent).toContain("CEP 78100-000");
  });
  it("o que não tem conteúdo não sai: nem a seção, nem a coluna", () => {
    let secao = ver();
    for (const id of ["contatos", "locais", "obras", "observacoes"]) expect(secao(id)).toBeNull();
    secao = ver({ contatos: [{ id: "k1", nome: "Marina Teste", principal: true, email: "marina@exemplo.example.com" }] });
    expect([...secao("contatos")!.querySelectorAll("th")].map((t) => t.textContent)).toEqual(["Nome", "E-mail"]);
  });
  it("locais: o principal primeiro e os números em ordem", () => {
    const secao = ver({ locais: [local("Unidade 10"), local("Unidade 2"), local("Matriz", { principal: true })] });
    expect([...secao("locais")!.querySelectorAll("tbody tr")].map((t) => t.querySelector("td")!.textContent)).toEqual(["Matriz (principal)", "Unidade 2", "Unidade 10"]);
  });
  it("telefone e WhatsApp iguais saem uma vez só", () => {
    const secao = ver({ contatos: [{ id: "k1", nome: "A", telefone: "65999990000", whatsapp: "65999990000" }, { id: "k2", nome: "B", telefone: "6532221111", whatsapp: "65999990000" }] });
    const [a, b] = [...secao("contatos")!.querySelectorAll("tbody tr")].map((t) => t.textContent);
    expect(a).toBe("A(65) 99999-0000");
    expect(b).toBe("B(65) 3222-1111(65) 99999-0000 (WhatsApp)");
  });
  it("o título diz de quem é a ficha", () => {
    expect(tituloDaFicha({ perfilCliente: true, fornecedor: null })).toBe("Ficha do cliente");
    expect(tituloDaFicha({ perfilCliente: false, fornecedor: { id: "f", perfilFornecedor: true } })).toBe("Ficha do fornecedor");
  });
});
