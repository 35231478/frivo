/** D-52 — trazer do orçamento os itens das planilhas da obra: as regras puras. Dados fictícios. */
import { describe, expect, it } from "vitest";
import { capituloDoGrupo, gruposDoOrcamento, jaNaPlanilha, precoDaLinha, soMarcados, totalDosGrupos, type OrcamentoOrigem } from "@/lib/projetos/planilha-orcamento";

const linha = (descricao: string, quantidade: number, valorUnitario: number, extra: Record<string, unknown> = {}) => ({ descricao, quantidade, valorUnitario, valorTotal: Math.round(quantidade * valorUnitario * 100) / 100, ...extra });
const ORC: OrcamentoOrigem = {
  servicos: [linha("Instalação de evaporadora", 24, 950, { codigo: "INST01", unidade: "un" }), linha("Teste de pressão", 2, 4800)],
  produtos: [linha("Evaporadora VRF", 24, 5200, { produtoId: "p1", unidade: "un" }), linha("Tubo de cobre 3/8", 360, 38, { produtoId: "p2", unidade: "m" })],
  despesas: [linha("Frete", 1, 1200)],
  materiais: [{ descricao: "Tubo de cobre 3/8", unidade: "m", quantidade: 40, custoUnit: 20, produtoId: "p2" }, { descricao: "Fita isolante", unidade: "un", quantidade: 6, custoUnit: 4.5, produtoId: "p3" }],
};

describe("gruposDoOrcamento", () => {
  it("contrato: cada grupo do orçamento vira um capítulo, com o preço vendido e o total igual ao das linhas", () => {
    const g = gruposDoOrcamento("CONTRATO", ORC);
    expect(g.map((x) => [x.nome, x.grupo, x.itens.length])).toEqual([["Serviços", null, 2], ["Produtos", null, 2], ["Despesas", null, 1]]);
    expect(g[0].itens[0]).toMatchObject({ id: null, codigo: "INST01", descricao: "Instalação de evaporadora", unidade: "un", quantidade: 24, valorUnitario: 950, produtoId: null, etapaId: null });
    expect(totalDosGrupos(g)).toBe(22800 + 9600 + 124800 + 13680 + 1200);
  });
  it("custo: o custo do catálogo no lugar do preço, o mesmo produto numa linha só, e os serviços de fora", () => {
    const g = gruposDoOrcamento("CUSTO", ORC, { p1: 3600, p2: 21 });
    expect(g.map((x) => [x.nome, x.grupo])).toEqual([["Produtos", "MATERIAL"], ["Despesas", "INDIRETOS"]]);
    expect(g[0].itens.map((i) => [i.descricao, i.quantidade, i.valorUnitario, i.produtoId])).toEqual([
      ["Evaporadora VRF", 24, 3600, "p1"], ["Tubo de cobre 3/8", 400, 21, "p2"], ["Fita isolante", 6, 4.5, "p3"], // sem custo médio: o gravado no orçamento
    ]);
  });
  it("grupo sem linha não vira capítulo; o serviço com ajuste de materiais leva ao total da linha", () => {
    expect(gruposDoOrcamento("CONTRATO", { servicos: [], produtos: [], despesas: [], materiais: [] })).toEqual([]);
    expect(precoDaLinha({ quantidade: 4, valorUnitario: 100, valorTotal: 430 })).toBe(107.5);
    expect(precoDaLinha({ quantidade: 4, valorUnitario: 100, valorTotal: 400 })).toBe(100);
  });
});

describe("repetir não duplica", () => {
  const g = gruposDoOrcamento("CONTRATO", ORC);
  it("o que já está na planilha é reconhecido, com outra caixa e outros espaços", () => {
    expect(jaNaPlanilha(g, [{ descricao: " instalação  DE evaporadora " }, { descricao: "Frete" }])).toEqual([[true, false], [false, false], [true]]);
    const todos = g.flatMap((x) => x.itens);
    expect(jaNaPlanilha(g, todos).flat().every(Boolean)).toBe(true);
  });
  it("duas linhas iguais no orçamento pedem duas na planilha; o item de aditivo não conta", () => {
    const dois = gruposDoOrcamento("CONTRATO", { ...ORC, servicos: [ORC.servicos[0], ORC.servicos[0]], produtos: [], despesas: [] });
    expect(jaNaPlanilha(dois, [{ descricao: "Instalação de evaporadora" }])).toEqual([[true, false]]);
    expect(jaNaPlanilha(dois, [{ descricao: "Instalação de evaporadora", origem: "ADITIVO" }])).toEqual([[false, false]]);
  });
  it("custo: o produto repartido entre as etapas responde pelo produto inteiro", () => {
    const c = gruposDoOrcamento("CUSTO", ORC);
    expect(jaNaPlanilha(c, [{ descricao: "Evaporadora 1º andar", produtoId: "p1" }, { descricao: "Evaporadora 2º andar", produtoId: "p1" }])).toEqual([[true, false, false], [false]]);
  });
  it("só os marcados vêm, e completam o capítulo de mesmo nome", () => {
    expect(soMarcados(g, new Set(["0-1", "2-0"])).map((x) => [x.nome, x.itens.map((i) => i.descricao)])).toEqual([["Serviços", ["Teste de pressão"]], ["Despesas", ["Frete"]]]);
    expect(capituloDoGrupo(g[0], [{ nome: "Equipamentos", grupo: null }, { nome: "serviços", grupo: null }])).toBe(1);
    expect(capituloDoGrupo(g[1], [{ nome: "Serviços", grupo: null }])).toBeNull();
    const c = gruposDoOrcamento("CUSTO", ORC);
    expect(capituloDoGrupo(c[0], [{ nome: "Produtos", grupo: "TERCEIROS" }])).toBeNull();
  });
});
