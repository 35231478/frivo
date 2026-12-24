/** Colar itens de uma planilha no orçamento: o texto copiado, as colunas, os grupos, o cadastro e o que não entra */
import { describe, expect, it } from "vitest";
import { interpretarColagem, lerTextoColado, sugerirColunas, type DoCadastro } from "@/lib/orcamentos/colar-itens";

const CADASTRO: DoCadastro[] = [
  { id: "p1", codigo: 7, nome: "Split 12.000 BTU/h", grupo: "PRODUTO" }, { id: "s1", codigo: "INST01", nome: "Instalação de split", grupo: "SERVICO" },
  { id: "p2", codigo: 8, nome: "Vácuo", grupo: "PRODUTO" }, { id: "s2", codigo: "VAC", nome: "Vácuo", grupo: "SERVICO" },
];
const colar = (texto: string, tipoPadrao: "SERVICO" | "PRODUTO" = "SERVICO") => {
  const linhas = lerTextoColado(texto), s = sugerirColunas(linhas);
  return { ...s, ...interpretarColagem(linhas, s.colunas, { comCabecalho: s.comCabecalho, tipoPadrao, cadastro: CADASTRO }) };
};
const T = (...linhas: string[][]) => linhas.map((l) => l.join("\t")).join("\r\n") + "\r\n";

describe("o texto copiado", () => {
  it("TAB, quebra do Windows, célula com quebra entre aspas e aspas de polegada", () => {
    expect(lerTextoColado('A\t"Split ""inverter""\ncom kit"\t2\r\nTubo\t"1/4 e 3/8\t5\r\n\r\n')).toEqual([["A", 'Split "inverter" com kit', "2"], ["Tubo", '"1/4 e 3/8', "5"]]);
  });
  it("linha curta ganha as células que faltam", () => {
    expect(lerTextoColado("a\tb\tc\nd")).toEqual([["a", "b", "c"], ["d", "", ""]]);
  });
});

describe("as colunas", () => {
  it("pelo cabeçalho, com pavimento, ambiente e tipo; unidade não entra", () => {
    expect(colar(T(["Pavimento", "Ambiente", "Descrição", "Un", "Qtde", "Preço unitário", "Total"], ["Térreo", "Loja", "Split", "un", "2", "1.800,00", "3.600,00"])))
      .toMatchObject({ comCabecalho: true, colunas: ["capitulo", "ambiente", "descricao", "", "quantidade", "valorUnitario", "total"], itens: [{ pavimento: "Térreo", ambiente: "Loja", quantidade: 2, valorUnitario: 1800 }], total: 3600 });
  });
  it("sem cabeçalho, pelo conteúdo: a maior coluna de texto é a descrição, e os números vêm depois dela", () => {
    expect(colar(T(["un", "Condensadora 24.000 BTU/h", "2", "R$ 3.500,00", "7.000,00"], ["m", "Tubo de cobre 3/8", "10,5", "42,90", "450,45"])))
      .toMatchObject({ comCabecalho: false, colunas: ["", "descricao", "quantidade", "valorUnitario", "total"], total: 7450.45 });
  });
  it("só a lista de nomes: quantidade 1 e sem preço", () => {
    expect(colar("Limpeza de duto\nTroca de filtro").itens).toMatchObject([{ descricao: "Limpeza de duto", quantidade: 1, valorUnitario: null }, { quantidade: 1 }]);
  });
});

describe("os itens", () => {
  it("casa com o cadastro pelo código e pelo nome; dois possíveis, nenhum, a não ser que o tipo decida", () => {
    const c = colar(T(["Código", "Tipo", "Descrição", "Qtd", "Valor unitário"], ["inst01", "", "Instalar evaporadora", "2", "900"], ["", "", "split 12.000 btu/h", "1", "1800"],
      ["", "", "Vacuo", "1", "50"], ["", "Serviço", "Vácuo", "1", "50"], ["", "Material", "Suporte", "2", "60"]));
    expect(c.itens.map((i) => [i.cadastroId, i.tipo])).toEqual([["s1", "SERVICO"], ["p1", "PRODUTO"], [null, "SERVICO"], ["s2", "SERVICO"], [null, "PRODUTO"]]);
  });
  it("o número da linha na coluna do código não vira o produto de mesmo código", () => {
    expect(colar(T(["Item", "Descrição", "Qtd", "Valor unitário"], ["7", "Dreno", "1", "90"])).itens[0].cadastroId).toBeNull();
  });
  it("títulos viram pavimento, e o numerado embaixo, ambiente; linha de total é ignorada", () => {
    const c = colar(T(["Item", "Descrição", "Qtd", "Valor unitário", "Total"], ["1", "TÉRREO", "", "", ""], ["1.1", "Recepção", "", "", ""], ["1.1.1", "Split", "1", "100", "100"],
      ["2", "COBERTURA", "", "", ""], ["2.1", "Split", "2", "100", "200"], ["", "TOTAL", "", "", "300"]));
    expect(c.itens.map((i) => [i.pavimento, i.ambiente])).toEqual([["TÉRREO", "Recepção"], ["COBERTURA", null]]);
    expect(c).toMatchObject({ grupos: 2, total: 300, erros: [] });
  });
  it("unitário com mais de dois decimais: vale o total da planilha; só com o total, o unitário sai dele", () => {
    expect(colar(T(["Descrição", "Qtd", "Valor unitário"], ["Tubo", "100", "12,345"])).itens[0]).toMatchObject({ valorUnitario: 12.35, valorTotal: 1234.5 });
    expect(colar(T(["Descrição", "Qtd", "Total"], ["Tubo", "4", "90"])).itens[0]).toMatchObject({ valorUnitario: 22.5, valorTotal: null });
  });
  it("a linha com erro fica de fora, com o número dela e o motivo", () => {
    const c = colar(T(["Descrição", "Qtd", "Valor unitário", "Total"], ["Split", "dois", "10", ""], ["Dreno", "2", "10", "25"], ["Suporte", "1", "10", "10"]));
    expect(c.itens.map((i) => i.descricao)).toEqual(["Suporte"]);
    expect(c.erros.map((e) => [e.linha, e.campo])).toEqual([[2, "quantidade"], [3, "total"]]);
  });
});
