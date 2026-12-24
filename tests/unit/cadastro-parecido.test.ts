import { describe, expect, it } from "vitest";
import { foneComparavel, gruposRepetidos, motivosDeRepeticao, nomeComparavel, parecidosCom, quaseIgual, type CadastroComparado } from "@/lib/clientes/parecidos";
import { camposDaJuncao, documentosDiferentes, nomeDoLocalJuntado } from "@/lib/clientes/juntar";

const c = (chave: string, d: Partial<CadastroComparado>): CadastroComparado => ({ chave, nome: chave, exibido: d.nome ?? chave, href: `/clientes/${chave}`, etiquetas: ["Cliente"], ativo: true, ...d });

describe("cadastro parecido: as regras", () => {
  it("nome: sem acento, sem Ltda nem ME; número e sigla distinguem", () => {
    expect(nomeComparavel("Climatização São José LTDA - ME")?.inteiro).toBe("climatizacao sao jose");
    expect(motivosDeRepeticao({ nome: "Padaria Pão Quente Ltda" }, { nome: "PADARIA PAO QUENTE" })).toEqual(["nome"]);
    expect(motivosDeRepeticao({ nome: "Climatisação Norte" }, { nome: "Climatização Norte" })).toEqual(["nome-parecido"]);
    expect(motivosDeRepeticao({ nome: "Supermercado Bom Preço 12" }, { nome: "Supermercado Bom Preço 13" })).toEqual([]);
    expect(motivosDeRepeticao({ nome: "Condomínio Bloco A" }, { nome: "Condomínio Bloco B" })).toEqual([]);
    expect(motivosDeRepeticao({ nome: "Lia" }, { nome: "Bia" })).toEqual([]);
  });
  it("uma letra: a mais, a menos, trocada ou fora de lugar", () => {
    for (const [a, b] of [["casa", "casas"], ["casas", "casa"], ["casa", "cata"], ["casa", "csaa"], ["casa", "casa"]]) expect(quaseIgual(a, b)).toBe(true);
    for (const [a, b] of [["casa", "cristal"], ["casa", "cato"], ["abcd", "badc"]]) expect(quaseIgual(a, b)).toBe(false);
  });
  it("telefone: com e sem 55, com e sem o 9; o DDD conta e número falso não", () => {
    expect(foneComparavel("+55 (62) 99999-1234")).toBe(foneComparavel("62 9999-1234"));
    expect(motivosDeRepeticao({ telefone: "(62) 3201-1000" }, { celular: "6232011000" })).toEqual(["telefone"]);
    expect(motivosDeRepeticao({ telefone: "(61) 3201-1000" }, { telefone: "(62) 3201-1000" })).toEqual([]);
    expect(foneComparavel("(00) 00000-0000")).toBeNull();
  });
  it("documento: igual é o mesmo; diferentes só dizem matriz e filial, mesmo com o nome igual", () => {
    expect(motivosDeRepeticao({ documento: "11.222.333/0001-81", nome: "A" }, { documento: "11222333000181", nome: "B" })).toEqual(["documento"]);
    expect(motivosDeRepeticao({ documento: "11222333000181", nome: "Rede Teste" }, { documento: "11222333000262", nome: "Rede Teste" })).toEqual(["matriz-filial"]);
    expect(motivosDeRepeticao({ documento: "11222333000181", nome: "Rede Teste" }, { documento: "45997418000153", nome: "Rede Teste" })).toEqual([]);
  });
  it("aviso ao criar: o mais forte primeiro, e o próprio cadastro fora", () => {
    const todos = [c("a", { nome: "Climatisação Norte" }), c("b", { nome: "Outro", email: "x@teste.test" }), c("d", { nome: "Climatização Norte", ativo: false })];
    expect(parecidosCom({ nome: "Climatização Norte", email: "X@teste.test" }, todos).map((p) => [p.chave, p.ativo, p.motivos])).toEqual([["d", false, ["nome"]], ["b", true, ["email"]], ["a", true, ["nome-parecido"]]]);
    expect(parecidosCom({ nome: "Climatização Norte" }, todos, "d").map((p) => p.chave)).toEqual(["a"]);
  });
  it("lista: agrupa, separa matriz e filial, e telefone de administradora não junta desconhecidos", () => {
    const sindico = Array.from({ length: 6 }, (_, i) => c(`s${i}`, { nome: `Condomínio ${["Ipê", "Jatobá", "Cedro", "Angico", "Peroba", "Aroeira"][i]}`, telefone: "(62) 3555-1000" }));
    const r = gruposRepetidos([c("a", { nome: "Climatização Norte" }), c("b", { nome: "Climatisação Norte" }), c("x", { nome: "Sozinho da Silva" }), ...sindico,
      c("m", { nome: "Rede Teste", documento: "11222333000181" }), c("f", { nome: "Rede Teste Filial", documento: "11222333000262" })]);
    expect(r.repetidos).toEqual([{ motivos: ["nome-parecido"], chaves: ["a", "b"] }]);
    expect(r.filiais).toEqual([{ motivos: ["matriz-filial"], chaves: ["m", "f"] }]);
  });
  it("5.000 cadastros comparados em menos de 3 segundos", () => {
    const muitos = Array.from({ length: 5000 }, (_, i) => c(`k${i}`, { nome: `Cliente ${String.fromCharCode(97 + (i % 26))}${(i * 7919).toString(36)} do Planalto`, telefone: `(62) 3${String(100000 + i).slice(-6)}0` }));
    const t = Date.now(); gruposRepetidos(muitos);
    expect(Date.now() - t).toBeLessThan(3000);
  });
});

describe("juntar cadastros: os campos", () => {
  it("completa o que falta, guarda o que é diferente e soma observações e e-mails", () => {
    const r = camposDaJuncao(
      { nome: "Rede", telefone: "(62) 3201-1000", email: null, cpfCnpj: null, cep: null, endereco: null, cidade: null, observacoes: "Portão azul", emailsFaturamento: ["a@x.test"] },
      { nome: "Rede Ltda", telefone: "6232011000", email: "b@x.test", cpfCnpj: "11222333000181", tipoPessoa: "JURIDICA", cep: "74000-000", endereco: "Rua 1", cidade: "Goiânia", observacoes: "Ligar antes", emailsFaturamento: ["A@x.test", "c@x.test"] });
    expect(r.dados).toMatchObject({ email: "b@x.test", cpfCnpj: "11222333000181", tipoPessoa: "JURIDICA", endereco: "Rua 1", observacoes: "Portão azul\nLigar antes", emailsFaturamento: ["a@x.test", "c@x.test"] });
    expect(r.diferentes).toEqual([{ campo: "nome", rotulo: "Nome", fica: "Rede", sai: "Rede Ltda" }]);
  });
  it("documentos diferentes não se juntam; o mesmo com pontuação, sim", () => {
    expect(documentosDiferentes("11.222.333/0001-81", "11222333000181")).toBe(false);
    expect(documentosDiferentes("11222333000181", "11222333000262")).toBe(true);
    expect(documentosDiferentes(null, "11222333000262")).toBe(false);
  });
  it("o local de mesmo nome leva o cadastro de origem", () => {
    expect(nomeDoLocalJuntado("Matriz", ["Loja"], "Rede B")).toBe("Matriz");
    expect(nomeDoLocalJuntado("matriz", ["Matriz", "matriz (Rede B)"], "Rede B")).toBe("matriz (Rede B 2)");
  });
});
