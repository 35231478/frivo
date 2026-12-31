import { describe, expect, it } from "vitest";
import { locaisDeOutroCliente, mesmoLugar, nomeAutomatico, planoDeJuncao } from "@/lib/clientes/locais-em-dobro";

const end = (o = {}) => ({ logradouro: "Rua das Acácias", numero: "140", complemento: null, bairro: "Centro", cidade: "Cidade Fictícia", cep: "30140-000", ...o });
describe("local em dobro: regras", () => {
  it("mesmo lugar: rua ou CEP com o número, sem acento, maiúscula e pontuação", () => {
    expect(mesmoLugar(end(), end({ logradouro: "RUA DAS ACACIAS", cep: "30140000", bairro: null }))).toBe(true);
    expect(mesmoLugar(end({ logradouro: "R. das Acácias" }), end())).toBe(true); // o CEP e o número
    expect(mesmoLugar(end({ cep: null }), end({ cidade: null }))).toBe(true);
  });
  it("na dúvida, não é o mesmo: número, cidade, complemento ou CEP diferentes; sem número, só com rua e CEP iguais", () => {
    for (const o of [{ numero: "142" }, { cidade: "Outra Cidade" }, { cep: "30140-999" }]) expect(mesmoLugar(end(), end(o)), JSON.stringify(o)).toBe(false);
    expect(mesmoLugar(end({ complemento: "Sala 3" }), end({ complemento: "Sala 5" }))).toBe(false);
    expect(mesmoLugar(end({ complemento: "Sala 3" }), end())).toBe(true);
    const sn = { numero: "S/N" };
    expect(mesmoLugar(end(sn), end(sn))).toBe(true);
    expect(mesmoLugar(end({ ...sn, cep: null }), end({ ...sn, cep: null }))).toBe(false);
    expect(mesmoLugar({}, {})).toBe(false);
  });
  it("só o nome automático conta como Principal", () => {
    expect(["Principal", " PRINCIPAL "].map(nomeAutomatico)).toEqual([true, true]);
    expect(["Loja principal", "Matriz", "", null].map(nomeAutomatico)).toEqual([false, false, false, false]);
  });
  it("fica quem tem registros; o nome escolhido vale; só o que falta passa; os dois em uso não se juntam", () => {
    const p = { id: "p", nome: "Principal", telefone: "(31) 3000-0000", cidade: "Cidade Fictícia" }, o = { id: "o", nome: "Matriz", cidade: "Cidade Ficticia", observacoes: "Portão 2" };
    expect(planoDeJuncao(p, o, { principal: 0, outro: 3 })).toEqual({ passaContrato: false, fica: "outro", dados: { telefone: "(31) 3000-0000", principal: true } });
    expect(planoDeJuncao(p, o, { principal: 0, outro: 0 })?.fica).toBe("outro");
    expect(planoDeJuncao(p, o, { principal: 2, outro: 0 })).toEqual({ passaContrato: false, fica: "principal", dados: { observacoes: "Portão 2", nome: "Matriz" } });
    expect(planoDeJuncao(p, o, { principal: 1, outro: 1 })).toBeNull();
  });

  it("o Principal só com contrato sai, e o contrato passa; com mais alguma coisa, ninguém sai", () => {
    const p = { id: "p", nome: "Principal", telefone: "(31) 3000-0000" }, o = { id: "o", nome: "Matriz" };
    expect(planoDeJuncao(p, o, { principal: 1, outro: 2, soContrato: true })).toEqual({ passaContrato: true, fica: "outro", dados: { telefone: "(31) 3000-0000", principal: true } });
    expect(planoDeJuncao(p, o, { principal: 1, outro: 0, soContrato: true })).toMatchObject({ passaContrato: false, fica: "principal" });
    expect(planoDeJuncao(p, o, { principal: 2, outro: 2, soContrato: false })).toBeNull();
  });

  it("nome de outro cliente: igual antes de quase igual; o nome do próprio cliente, o genérico e o número diferente não contam", () => {
    const clientes = [{ id: "a", nome: "Clínica Fictícia Ltda" }, { id: "b", nome: "Padaria Trigo Fictícia", nomeFantasia: "Trigo Bom Demais" }, { id: "c", nome: "Padaria Trigo Fictício" }, { id: "d", nome: "Clinica Ficticia" }, { id: "e", nome: "Loja 12 do Centro" }, { id: "f", nome: "Principal" }];
    const de = (nome: string) => locaisDeOutroCliente([{ id: "l", nome, clienteId: "a" }], clientes).map((x) => [x.parece.id, x.igual]);
    expect(de("padaria trigo ficticio")).toEqual([["c", true]]);
    expect(de("Trigo Bom Demaiz")).toEqual([["b", false]]);
    for (const nome of ["Clínica Fictícia", "Matriz", "Loja 13 do Centro", "Principal"]) expect(de(nome)).toEqual([]);
  });
});
