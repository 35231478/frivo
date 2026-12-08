/**
 * Locais do cliente (anotação do Edione, 07/12): o texto de copiar e compartilhar, o link do mapa e o que a consulta
 * do CNPJ preenche no local.
 */
import { describe, expect, it } from "vitest";
import { aplicarConsultaNoLocal, linkMapaDoLocal, textoDoLocal } from "@/lib/clientes/local";

const local = { nome: "Loja Centro", logradouro: "Rua das Flores", numero: "120", bairro: "Centro", cidade: "Campinas", estado: "SP", cep: "13010-000" };

describe("linkMapaDoLocal", () => {
  it("usa a posição gravada quando há", () => {
    expect(linkMapaDoLocal({ ...local, latitude: -22.9, longitude: -47.06 })).toBe("https://www.google.com/maps/search/?api=1&query=-22.9,-47.06");
  });
  it("sem posição, usa o endereço escrito", () => {
    const l = linkMapaDoLocal(local)!;
    expect(l.startsWith("https://www.google.com/maps/search/?api=1&query=")).toBe(true);
    expect(decodeURIComponent(l)).toContain("Rua das Flores, 120");
  });
  it("sem endereço e sem posição, nada", () => {
    expect(linkMapaDoLocal({ nome: "Vazio" })).toBeNull();
  });
});

describe("textoDoLocal", () => {
  it("nome, endereço numa linha e o link do mapa", () => {
    const t = textoDoLocal(local).split("\n");
    expect(t[0]).toBe("Loja Centro");
    expect(t[1]).toContain("Rua das Flores, 120");
    expect(t[1]).toContain("Campinas/SP");
    expect(t[2]).toMatch(/^https:\/\/www\.google\.com\/maps/);
  });
});

describe("aplicarConsultaNoLocal", () => {
  const vazio = { nome: "", logradouro: "", numero: "", complemento: "", bairro: "", cidade: "", estado: "", cep: "", razaoSocial: "", nomeFantasia: "" };
  const consulta = { nome: "Rede Fictícia Ltda", nomeFantasia: "Loja Norte", endereco: "Av. Brasil", numero: "900", bairro: "Jardim", cidade: "Campinas", estado: "SP", cep: "13020-000" };

  it("o nome dado ao local não muda", () => {
    const r = aplicarConsultaNoLocal({ ...vazio, nome: "Matriz" }, consulta);
    expect(r.nome).toBe("Matriz");
    expect(r).toMatchObject({ razaoSocial: "Rede Fictícia Ltda", nomeFantasia: "Loja Norte", logradouro: "Av. Brasil", cidade: "Campinas" });
  });
  it("local sem nome recebe a fantasia", () => {
    expect(aplicarConsultaNoLocal(vazio, consulta).nome).toBe("Loja Norte");
    expect(aplicarConsultaNoLocal(vazio, { ...consulta, nomeFantasia: "" }).nome).toBe("Rede Fictícia Ltda");
  });
  it("o endereço só entra nos campos vazios", () => {
    const r = aplicarConsultaNoLocal({ ...vazio, nome: "X", logradouro: "Rua Digitada", numero: "5" }, consulta);
    expect(r).toMatchObject({ logradouro: "Rua Digitada", numero: "5", bairro: "Jardim", cep: "13020-000" });
  });
});
