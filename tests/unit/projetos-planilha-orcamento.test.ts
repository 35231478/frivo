/** D-52 — trazer do orçamento os itens das planilhas da obra: as regras puras. Dados fictícios. */
import { describe, expect, it } from "vitest";
import { capituloDoGrupo, comEtapa, gruposDoOrcamento, jaNaPlanilha, precoDaLinha, soMarcados, totalDosGrupos, type OrcamentoOrigem } from "@/lib/projetos/planilha-orcamento";
import { etapaDoPavimento, nivelDoNome } from "@/lib/projetos/pavimento";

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

/* ───────── D-67: por pavimento ───────── */

const no = (pavimento: string | null, ordem: number, ambiente: string | null = null) => ({ pavimento, ambiente, ordem });
const PREDIO: OrcamentoOrigem = {
  servicos: [
    linha("Instalação de evaporadora", 4, 333.33, no("Térreo", 0)), linha("Instalação de evaporadora", 6, 333.33, no("1º pavimento", 2, "Recepção")),
    linha("Projeto executivo", 1, 4500.05, no(null, 6)),
  ],
  produtos: [
    linha("Evaporadora VRF", 4, 5200.1, { produtoId: "p1", unidade: "un", ...no("Térreo", 1) }), linha("Evaporadora VRF", 4, 5200.1, { produtoId: "p1", unidade: "un", ...no("1º pavimento", 3, "Recepção") }),
    linha("Evaporadora VRF", 2, 5200.1, { produtoId: "p1", unidade: "un", ...no("1º Pavimento ", 4, "Sala 1") }), linha("Condensadora VRF", 1, 48000, { produtoId: "p9", unidade: "un", ...no("Cobertura", 5) }),
  ],
  despesas: [linha("Frete", 1, 1200)],
  materiais: [
    { descricao: "Tubo de cobre 3/8", unidade: "m", quantidade: 40, custoUnit: 20, produtoId: "p2", pavimento: "Térreo" },
    { descricao: "Tubo de cobre 3/8", unidade: "m", quantidade: 60, custoUnit: 20, produtoId: "p2", pavimento: "1º pavimento" },
  ],
};
const ETAPAS = [{ id: "e0", nome: "Mobilização" }, { id: "e1", nome: "Térreo: infraestrutura" }, { id: "e2", nome: "1º andar: infraestrutura" }, { id: "e3", nome: "1º andar: equipamentos" }, { id: "e4", nome: "11º andar: infraestrutura" }];
const soma = (o: OrcamentoOrigem) => Math.round([...o.servicos, ...o.produtos, ...o.despesas].reduce((s, l) => s + l.valorTotal, 0) * 100) / 100;

describe("orçamento por pavimento", () => {
  it("contrato: um capítulo por pavimento, na ordem da proposta, serviços e produtos juntos, com a mesma soma do orçamento", () => {
    const g = gruposDoOrcamento("CONTRATO", PREDIO);
    expect(g.map((x) => [x.nome, x.itens.map((i) => [i.descricao, i.quantidade, i.ambiente ?? null])])).toEqual([
      ["Térreo", [["Instalação de evaporadora", 4, null], ["Evaporadora VRF", 4, null]]],
      ["1º pavimento", [["Instalação de evaporadora", 6, "Recepção"], ["Evaporadora VRF", 4, "Recepção"], ["Evaporadora VRF", 2, "Sala 1"]]],
      ["Cobertura", [["Condensadora VRF", 1, null]]],
      ["Outros itens", [["Projeto executivo", 1, null]]],
      ["Despesas", [["Frete", 1, null]]],
    ]);
    expect(totalDosGrupos(g)).toBe(soma(PREDIO));
    expect(g.flatMap((x) => x.itens).every((i) => i.etapaId === null)).toBe(true);
  });
  it("custo: o mesmo produto numa linha por pavimento, com o material dos serviços dele, ligado à etapa do andar", () => {
    const g = gruposDoOrcamento("CUSTO", PREDIO, { p1: 3600 }, ETAPAS);
    expect(g.map((x) => [x.nome, x.grupo, x.itens.map((i) => [i.descricao, i.quantidade, i.etapaId])])).toEqual([
      ["Térreo", "MATERIAL", [["Evaporadora VRF", 4, "e1"], ["Tubo de cobre 3/8", 40, "e1"]]],
      ["1º pavimento", "MATERIAL", [["Evaporadora VRF", 6, "e2"], ["Tubo de cobre 3/8", 60, "e2"]]],
      ["Cobertura", "MATERIAL", [["Condensadora VRF", 1, null]]],
      ["Despesas", "INDIRETOS", [["Frete", 1, null]]],
    ]);
    // A soma é a mesma de trazer sem os pavimentos
    const semAndar = { ...PREDIO, servicos: PREDIO.servicos.map((l) => ({ ...l, pavimento: null })), produtos: PREDIO.produtos.map((l) => ({ ...l, pavimento: null })) };
    expect(gruposDoOrcamento("CUSTO", semAndar, { p1: 3600 }).map((x) => x.nome)).toEqual(["Produtos", "Despesas"]);
    expect(totalDosGrupos(g)).toBe(totalDosGrupos(gruposDoOrcamento("CUSTO", semAndar, { p1: 3600 })));
    expect(comEtapa(g[1], "e3").itens.map((i) => i.etapaId)).toEqual(["e3", "e3"]);
  });
  it("o mesmo item em dois pavimentos: trazido no 1º, segue faltando no térreo; repetir com tudo na planilha não traz nada", () => {
    for (const p of ["CONTRATO", "CUSTO"] as const) {
      const g = gruposDoOrcamento(p, PREDIO);
      const naTela = (x: (typeof g)[number]) => x.itens.map((i) => ({ ...i, capitulo: x.nome }));
      const ja = jaNaPlanilha(g, naTela(g[1]));
      expect([ja[0].some(Boolean), ja[1].every(Boolean)]).toEqual([false, true]);
      expect(jaNaPlanilha(g, g.flatMap(naTela)).flat().every(Boolean)).toBe(true);
    }
  });
  it("trazido antes de o orçamento ter pavimento (capítulo Produtos): o material não vem outra vez", () => {
    const g = gruposDoOrcamento("CUSTO", PREDIO);
    expect(jaNaPlanilha(g, [{ descricao: "Evaporadora VRF", produtoId: "p1", capitulo: "Produtos" }]).map((x) => x[0])).toEqual([true, true, false, false]);
  });
  it("completa o capítulo do pavimento já na planilha, com ou sem acento", () => {
    const g = gruposDoOrcamento("CONTRATO", PREDIO);
    expect(capituloDoGrupo(g[0], [{ nome: "Dutos", grupo: null }, { nome: "TERREO", grupo: null }])).toBe(1);
  });
});

describe("a etapa do pavimento", () => {
  it("lê o andar escrito de vários jeitos", () => {
    expect(["Térreo", "1º pavimento", "3º andar: dutos", "Pavimento 02", "Pav. 4", "2o piso", "5", "Subsolo", "2º subsolo", "Cobertura", "Mezanino", "Mobilização", "Torre 2: 3º andar", "Sala 12"].map(nivelDoNome))
      .toEqual(["0", "1", "3", "2", "4", "2", "5", "s1", "s2", "cobertura", "mezanino", null, "3", null]);
  });
  it("a do nome; sem ela, a do mesmo andar, na mesma torre; várias no andar, a primeira", () => {
    expect(etapaDoPavimento("1º pavimento", ETAPAS)).toBe("e2");
    expect(etapaDoPavimento("térreo", ETAPAS)).toBe("e1");
    expect(etapaDoPavimento("2º pavimento", ETAPAS)).toBeNull();
    expect(etapaDoPavimento(null, ETAPAS)).toBeNull();
    const torres = [{ id: "a", nome: "Torre A: 1º andar" }, { id: "b", nome: "Torre B: 1º andar" }, { id: "l", nome: "Dutos, loja 21" }, { id: "l2", nome: "Dutos, loja 2" }];
    expect(etapaDoPavimento("Torre B 1º pavimento", torres)).toBe("b");
    expect(etapaDoPavimento("Loja 2", torres)).toBe("l2");
  });
});
