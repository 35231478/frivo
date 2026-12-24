import { describe, expect, it } from "vitest";
import { enderecoDoLocal, localCombina, filtrarPorBusca, outrosTermosDoLocal, temAsPalavras } from "@/lib/locais/busca";
import { UNIDADE } from "@/components/cadastro-rapido/definicoes";

const escola = { id: "l1", nome: "Escola Teste", logradouro: "Rua das Flores", numero: "120", bairro: "Centro", cidade: "Goiânia", estado: "GO", cep: "74000-100", cnpj: "11.222.333/0001-81" };

describe("achar o local certo entre muitos", () => {
  it("palavras em qualquer ordem, sem acento; todas têm de bater", () => {
    expect(temAsPalavras("Rua das Flores, Goiânia", "goiania flores")).toBe(true);
    expect(temAsPalavras("Rua das Flores, Goiânia", "flores anápolis")).toBe(false);
    expect(temAsPalavras("qualquer", "  ")).toBe(true);
    const lista = ["Loja 17", "Loja 117", "Rua das Flores, Goiânia"];
    expect(filtrarPorBusca(lista, (x) => x, "loja 17")).toEqual(["Loja 17"]);
    expect(filtrarPorBusca(lista, (x) => x, "goiania flores")).toEqual(["Rua das Flores, Goiânia"]);
    expect(filtrarPorBusca(lista, (x) => x, " ")).toEqual(lista);
  });
  it("acha pelo endereço, CEP e CNPJ com e sem pontuação", () => {
    for (const q of ["escola flores", "120 centro", "74000100", "74000-100", "11222333000181", "centro goiania/go"]) expect([q, localCombina(escola, q)]).toEqual([q, true]);
    expect(localCombina(escola, "anapolis")).toBe(false);
  });
  it("dois locais de mesmo nome se distinguem pelo endereço no seletor", () => {
    const outro = { ...escola, id: "l2", numero: "980", bairro: "Setor Sul" };
    expect(UNIDADE.opcao(escola).descricao).toBe("Rua das Flores, 120, Centro, Goiânia/GO");
    expect(UNIDADE.opcao(outro).descricao).toBe("Rua das Flores, 980, Setor Sul, Goiânia/GO");
  });
  it("só o que está preenchido; sem endereço, nada sobra", () => {
    expect(enderecoDoLocal({ id: "x", nome: "Loja", cidade: "Anápolis" })).toBe("Anápolis");
    expect(enderecoDoLocal({ id: "x", nome: "Loja", logradouro: " " })).toBe("");
    expect(outrosTermosDoLocal({ id: "x", nome: "Loja" })).toBe("");
    expect(UNIDADE.opcao({ id: "x", nome: "Loja", ativo: false })).toMatchObject({ value: "x", descricao: undefined });
  });
});
