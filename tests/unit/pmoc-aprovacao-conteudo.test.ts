/** D-29: o que mudou no registro do mês depois da aprovação do RT (regras puras) */
import { describe, expect, it } from "vitest";
import { compararConteudo, conteudoDoBanco, listaDeMudancas, tituloDaAlteracao, type ConteudoDoMes, type LinhaAprovada } from "@/lib/pmoc-aprovacao-conteudo";

const linha = (n: number, extra: Partial<LinhaAprovada> = {}): LinhaAprovada => ({
  k: `c1|q${n}`, eq: `Split ${n}`, osId: "os1", os: "OS-10", dia: "2027-02-10", situacao: "Realizada", tecnicoId: "t1", tecnico: "Beto", observacao: null, ...extra,
});
const mes = (linhas: LinhaAprovada[], extra: Partial<ConteudoDoMes> = {}): ConteudoDoMes => ({ v: 1, linhas, respostas: { os1: "aaa" }, ocorrencias: [], ...extra });
const mudou = (a: ConteudoDoMes, b: ConteudoDoMes) => compararConteudo(a, b).mudancas;

describe("D-29: comparar o mês aprovado com o de agora", () => {
  it("igual não acusa nada; o tempo passar e o cadastro renomeado também não", () => {
    expect(mudou(mes([linha(1)]), mes([linha(1)]))).toEqual([]);
    expect(mudou(mes([linha(1, { situacao: "Prevista" })]), mes([linha(1, { situacao: "Atrasada" })]))).toEqual([]);
    expect(mudou(mes([linha(1)]), mes([linha(1, { eq: "Split da recepção", tecnico: "Beto Lima" })]))).toEqual([]);
  });
  it("situação, data, técnico e observação; a mesma mudança em vários equipamentos da OS sai numa linha só", () => {
    const antes = mes([1, 2, 3].map((n) => linha(n, { situacao: "Atrasada", tecnicoId: null, tecnico: null })));
    expect(mudou(antes, mes([1, 2, 3].map((n) => linha(n))))).toEqual(["OS-10, 3 equipamentos: Atrasada → Realizada"]);
    expect(mudou(mes([linha(1)]), mes([linha(1, { dia: "2027-02-12", tecnicoId: "t2", tecnico: "Lia", observacao: "Filtro trocado" })]))).toEqual([
      "OS-10, Split 1: data de 10/02/2027 para 12/02/2027", "OS-10, Split 1: técnico Beto → Lia", "OS-10, Split 1: observação do técnico alterada",
    ]);
  });
  it("equipamento que entrou ou saiu do mês; respostas do formulário; as OS que mudaram saem para achar a data", () => {
    const r = compararConteudo(mes([linha(1), linha(2)]), mes([linha(1), linha(3)], { respostas: { os1: "bbb" } }));
    expect(r.mudancas).toEqual(["OS-10, Split 3: incluído no mês", "OS-10, Split 2: retirado do mês", "OS-10: respostas do formulário alteradas"]);
    expect(r.osIds).toEqual(["os1"]);
  });
  it("ocorrências: registrada, alterada e excluída", () => {
    const o = (id: string, extra = {}) => ({ id, dia: "2027-02-11", eq: "Split 1", descricao: "Ruído", gravidade: "BAIXA", ...extra });
    const r = compararConteudo(mes([], { ocorrencias: [o("a"), o("b")] }), mes([], { ocorrencias: [o("b", { gravidade: "ALTA" }), o("c")] }));
    expect(r.mudancas).toEqual(["Ocorrência de 11/02/2027, Split 1: gravidade Baixa → Alta", "Ocorrência de 11/02/2027, Split 1: registrada", "Ocorrência de 11/02/2027, Split 1: excluída ou movida de mês"]);
    expect(r.ocorrenciaIds).toEqual(["b", "c", "a"]);
  });
  it("o título com o dia e o mês; a lista cortada diz quantas faltam; JSON estranho não compara", () => {
    expect(tituloDaAlteracao("2027-03-05")).toBe("Alterado depois da aprovação em 05/03.");
    expect(tituloDaAlteracao(null)).toBe("Alterado depois da aprovação.");
    expect(listaDeMudancas(["a", "b", "c"], 2)).toEqual(["a", "b", "E mais 1 alteração."]);
    expect([null, "x", {}, { v: 2 }].map(conteudoDoBanco)).toEqual([null, null, null, null]);
  });
});
