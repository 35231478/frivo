/**
 * Projetos / obras (O-2, PR B) — as regras puras da planilha de custo (lib/projetos/custo.ts):
 *  - os capítulos padrão do sistema e o grupo do resultado (sem grupo = material);
 *  - o custo por dia do colaborador e a média da função (1 pessoa só para quem vê o Custo de pessoal);
 *  - os dias de trabalho do prazo e a mão de obra que acompanha o prazo;
 *  - a receita (valor fechado › planilha do contrato › etapas), o custo por grupo, o lucro e a margem;
 *  - os modelos de composição: o que se grava, o multiplicador, o custo atual do catálogo e o capítulo que vira modelo.
 * Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import {
  aplicarComposicao, aplicarComposicaoSchema, CAPITULOS_PADRAO_SISTEMA, capituloComoModelo, capitulosPadraoSchema, composicaoSchema, custoDiaDoColaborador,
  DIAS_TRABALHO_MES, diasDeTrabalho, grupoDe, mediaDaFuncao, quantidadeMaoDeObra, receitaDaObra, resultadoPrevisto, salvarComoModeloSchema,
} from "@/lib/projetos/custo";

describe("capítulos padrão e grupos", () => {
  it("os do sistema, na ordem, com o grupo do resultado; sem grupo conta como material", () => {
    expect(CAPITULOS_PADRAO_SISTEMA.map((c) => `${c.nome}:${c.grupo}`)).toEqual([
      "Dutos:MATERIAL", "Rede frigorígena:MATERIAL", "Elétrica e dreno:MATERIAL", "Equipamentos:MATERIAL", "Mão de obra:MAO_DE_OBRA",
      "Terceiros:TERCEIROS", "Despesas indiretas:INDIRETOS", "Impostos estimados:IMPOSTOS",
    ]);
    expect([grupoDe(null), grupoDe("TERCEIROS"), grupoDe("qualquer")]).toEqual(["MATERIAL", "TERCEIROS", "MATERIAL"]);
  });
  it("os capítulos padrão da empresa: nome e grupo obrigatórios, até 40", () => {
    const r = capitulosPadraoSchema.safeParse({ capitulos: [{ nome: " ", grupo: "MATERIAL" }, { nome: "Dutos", grupo: "OUTRO" }] });
    expect(Object.fromEntries(r.error!.issues.map((i) => [i.path.join("."), i.message]))).toEqual({ "capitulos.0.nome": "Informe o nome do capítulo.", "capitulos.1.grupo": "Escolha o grupo." });
    expect(capitulosPadraoSchema.safeParse({ capitulos: [] }).error!.issues[0].message).toBe("Informe ao menos um capítulo.");
  });
});

describe("mão de obra", () => {
  it("o custo por dia: o custo do mês ÷ 22 dias; o diarista usa os dias dele", () => {
    expect(DIAS_TRABALHO_MES).toBe(22);
    expect(custoDiaDoColaborador(6600, "CLT", null)).toBe(300);
    expect(custoDiaDoColaborador(4000, "DIARISTA", 20)).toBe(200);
    expect(custoDiaDoColaborador(4000, "DIARISTA", null)).toBe(181.82);
    expect(custoDiaDoColaborador(0, "CLT", null)).toBe(0);
  });
  it("a média da função: sem quem não tem custo; com 1 pessoa só para quem vê o Custo de pessoal; o número de pessoas só para ele", () => {
    const cargo = { id: "cg1", nome: "Instalador" };
    expect(mediaDaFuncao(cargo, [300, 0, 260], false)).toEqual({ cargoId: "cg1", nome: "Instalador", colaboradores: 0, custoDia: 280 });
    expect(mediaDaFuncao(cargo, [300, 0, 260], true)).toEqual({ cargoId: "cg1", nome: "Instalador", colaboradores: 2, custoDia: 280 });
    // Uma pessoa: a média seria o custo dela — só quem já vê o Custo de pessoal recebe
    expect(mediaDaFuncao(cargo, [300], false).custoDia).toBeNull();
    expect(mediaDaFuncao(cargo, [300], true)).toMatchObject({ custoDia: 300, colaboradores: 1 });
    expect(mediaDaFuncao(cargo, [], true).custoDia).toBeNull();
  });
  it("os dias de trabalho do prazo: segunda a sexta, mais sábado e domingo se a obra usa; sem início ou fim, null", () => {
    // 01/12/2026 é terça; até 14/12 (segunda): 10 dias úteis, 12 com sábado, 14 com os dois
    expect(diasDeTrabalho("2026-12-01", "2026-12-14", { incluiSabado: false, incluiDomingo: false })).toBe(10);
    expect(diasDeTrabalho("2026-12-01", "2026-12-14", { incluiSabado: true, incluiDomingo: false })).toBe(12);
    expect(diasDeTrabalho("2026-12-01", "2026-12-14", { incluiSabado: true, incluiDomingo: true })).toBe(14);
    expect(diasDeTrabalho(null, "2026-12-14", { incluiSabado: false, incluiDomingo: false })).toBeNull();
    expect(diasDeTrabalho("2026-12-14", "2026-12-01", { incluiSabado: false, incluiDomingo: false })).toBeNull();
  });
  it("a linha: pessoas × dias; sem dias, o prazo da obra; sem pessoas, não é mão de obra", () => {
    expect(quantidadeMaoDeObra({ pessoas: 3, dias: 12.5 }, 40)).toBe(37.5);
    expect(quantidadeMaoDeObra({ pessoas: 3, dias: null }, 40)).toBe(120);
    expect(quantidadeMaoDeObra({ pessoas: 3, dias: null }, null)).toBeNull();
    expect(quantidadeMaoDeObra({ pessoas: null, dias: 10 }, 40)).toBeNull();
  });
});

describe("resultado previsto", () => {
  it("a receita: o valor fechado; sem ele, a planilha do contrato; sem ela, as etapas com valor", () => {
    expect(receitaDaObra(480000, 470000, 100)).toEqual({ receita: 480000, origem: "VALOR_FECHADO" });
    expect(receitaDaObra(null, 470000, 100)).toEqual({ receita: 470000, origem: "PLANILHA_CONTRATO" });
    expect(receitaDaObra(null, 0, 150000)).toEqual({ receita: 150000, origem: "ETAPAS" });
    expect(receitaDaObra(null, null, null)).toEqual({ receita: null, origem: null });
  });
  it("o custo por grupo, o lucro e a margem (1 casa); sem grupo conta como material", () => {
    const r = resultadoPrevisto({ receita: 480000, origem: "VALOR_FECHADO" }, [
      { grupo: "MATERIAL", itens: [{ quantidade: 40, valorUnitario: 2890 }, { quantidade: 120, valorUnitario: 185.5 }] },
      { grupo: null, itens: [{ quantidade: 1, valorUnitario: 1000 }] },
      { grupo: "MAO_DE_OBRA", itens: [{ quantidade: 120, valorUnitario: 280 }] },
      { grupo: "TERCEIROS", itens: [{ quantidade: 1, valorUnitario: 18000 }] },
      { grupo: "INDIRETOS", itens: [] },
      { grupo: "IMPOSTOS", itens: [{ quantidade: 1, valorUnitario: 43200 }] },
    ]);
    expect(r.grupos.map((g) => [g.grupo, g.rotulo, g.valor])).toEqual([
      ["MATERIAL", "Material", 138860], ["MAO_DE_OBRA", "Mão de obra", 33600], ["TERCEIROS", "Terceiros", 18000], ["INDIRETOS", "Despesas indiretas", 0], ["IMPOSTOS", "Impostos", 43200],
    ]);
    expect([r.custo, r.lucro, r.margem, r.temCusto]).toEqual([233660, 246340, 51.3, true]);
  });
  it("prejuízo: lucro e margem negativos; sem receita: só o custo; sem planilha: nada a mostrar", () => {
    const caps = [{ grupo: "MATERIAL", itens: [{ quantidade: 1, valorUnitario: 120000 }] }];
    expect(resultadoPrevisto({ receita: 100000, origem: "VALOR_FECHADO" }, caps)).toMatchObject({ custo: 120000, lucro: -20000, margem: -20 });
    expect(resultadoPrevisto({ receita: null, origem: null }, caps)).toMatchObject({ custo: 120000, lucro: null, margem: null });
    expect(resultadoPrevisto({ receita: 100000, origem: "VALOR_FECHADO" }, [])).toMatchObject({ custo: 0, lucro: 100000, temCusto: false });
  });
});

describe("modelos de composição", () => {
  it("o modelo: nome, ao menos um item, números pt-BR; erro no campo", () => {
    const ok = composicaoSchema.parse({ nome: " Ponto de split 12.000 ", unidade: "ponto", grupo: "MATERIAL", itens: [{ descricao: "Tubulação de cobre", unidade: "m", quantidade: "6,5", custoUnitario: "96,80" }] });
    expect(ok).toEqual({ nome: "Ponto de split 12.000", unidade: "ponto", grupo: "MATERIAL", itens: [{ descricao: "Tubulação de cobre", unidade: "m", quantidade: 6.5, custoUnitario: 96.8, produtoId: null }] });
    const r = composicaoSchema.safeParse({ nome: "", itens: [{ descricao: "", quantidade: "-1", custoUnitario: "abc" }] });
    expect(Object.fromEntries(r.error!.issues.map((i) => [i.path.join("."), i.message]))).toEqual({
      nome: "Informe o nome do modelo.", "itens.0.descricao": "Informe a descrição.", "itens.0.quantidade": "Quantidade inválida. Confira o campo.", "itens.0.custoUnitario": "Custo inválido. Confira o campo.",
    });
    expect(composicaoSchema.safeParse({ nome: "X", itens: [] }).error!.issues[0].message).toBe("Inclua ao menos um item.");
  });
  it("aplicar: quantidade × multiplicador; o produto com custo atual usa ele, sem custo de compra usa o do modelo; a linha livre usa o do modelo", () => {
    const itens = [
      { descricao: "Tubulação de cobre", unidade: "m", quantidade: 6.5, custoUnitario: 90, produtoId: "pTubo" },
      { descricao: "Suporte", unidade: "un", quantidade: 1, custoUnitario: 70, produtoId: "pSemCusto" },
      { descricao: "Mão de obra terceirizada", unidade: "vb", quantidade: 1, custoUnitario: 150, produtoId: null },
    ];
    const r = aplicarComposicao(itens, 12, new Map([["pTubo", 96.8]]));
    expect(r.map((i) => [i.descricao, i.quantidade, i.valorUnitario, i.produtoId])).toEqual([
      ["Tubulação de cobre", 78, 96.8, "pTubo"], ["Suporte", 12, 70, "pSemCusto"], ["Mão de obra terceirizada", 12, 150, null],
    ]);
    expect(r[0]).toMatchObject({ id: null, etapaId: null, cargoId: null, pessoas: null, dias: null });
    expect(aplicarComposicaoSchema.safeParse({ composicaoId: "c1", multiplicador: "0" }).error!.issues[0].message).toBe("Informe quantas unidades (maior que zero).");
    expect(aplicarComposicaoSchema.parse({ composicaoId: "c1", multiplicador: "2,5" }).multiplicador).toBe(2.5);
  });
  it("o capítulo vira modelo: a quantidade por 1 unidade (÷ as unidades que o capítulo representa)", () => {
    expect(capituloComoModelo([{ descricao: "Tubulação", unidade: "m", quantidade: 78, valorUnitario: 96.8, produtoId: "pTubo" }], 12))
      .toEqual([{ descricao: "Tubulação", unidade: "m", quantidade: 6.5, custoUnitario: 96.8, produtoId: "pTubo" }]);
    expect(salvarComoModeloSchema.safeParse({ nome: "X", unidades: "0", capituloId: "c" }).error!.issues[0].path).toEqual(["unidades"]);
  });
});
