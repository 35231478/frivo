/**
 * Projetos / obras (O-2, PR A) — as regras puras da planilha do contrato (lib/projetos/planilha.ts):
 *  - o número como a pessoa digita ou cola (pt-BR e não), totais, subtotal por capítulo e total;
 *  - o total contra o valor fechado (o aviso de divergência);
 *  - o que a grade manda ao salvar (erros por campo, limites, mão de obra = pessoas × dias);
 *  - a trilha do que mudou de VALOR (novo, excluído, quantidade, unitário, total; texto sozinho não entra);
 *  - a importação: cabeçalho achado, ligação sugerida, capítulo pela linha só com descrição ou pela coluna, totais e
 *    linhas vazias ignorados, erro por linha com o número da linha original, célula numérica do Excel;
 *  - colar várias linhas na grade a partir da coluna onde se colou.
 * Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import {
  acharCabecalho, capitulosDaImportacao, diferencasDeValor, divergenciaContrato, interpretarLinhas, lerColagem, lerNumero, ligacaoPorNomes, ligadasPorNome,
  MAX_ITENS_PLANILHA, MSG_DESCRICAO, MSG_NOME_CAPITULO, normalizarItem, planilhaGradeSchema, reais, subtotalCapitulo, sugerirLigacao, textoDivergencia, totalItem,
  totalPlanilha, itemGradeSchema,
} from "@/lib/projetos/planilha";

const sp = (s: string | null) => (s ?? "").replace(/ /g, " ");

describe("números", () => {
  it("lê o número como se digita ou cola: pt-BR, inglês, com R$ e milhar; o resto é null", () => {
    const casos: [unknown, number | null][] = [
      ["1.234,56", 1234.56], ["1234,56", 1234.56], ["1234.56", 1234.56], ["R$ 1.234,56", 1234.56], ["1,234.56", 1234.56],
      ["1.250", 1250], ["12,5", 12.5], ["12,5%", 12.5], [" 40 ", 40], ["0,25", 0.25], ["-3", -3], [7.5, 7.5],
      ["", null], ["  ", null], ["doze", null], ["1,2,3", null], [Number.NaN, null], [null, null], [undefined, null], [{}, null],
    ];
    for (const [v, n] of casos) expect(lerNumero(v), String(v)).toBe(n);
  });
  it("total do item com 2 casas, subtotal do capítulo e total da planilha", () => {
    expect(totalItem({ quantidade: 24, valorUnitario: 312.4 })).toBe(7497.6);
    expect(totalItem({ quantidade: 1.3333, valorUnitario: 10 })).toBe(13.33);
    const caps = [{ itens: [{ quantidade: 120, valorUnitario: 185.5 }, { quantidade: 24, valorUnitario: 312.4 }] }, { itens: [] }, { itens: [{ quantidade: 0.1, valorUnitario: 0.2 }] }];
    expect(subtotalCapitulo(caps[0])).toBe(29757.6);
    expect(totalPlanilha(caps)).toBe(29757.62);
    expect(sp(reais(29757.6))).toBe("R$ 29.757,60");
  });
  it("o total contra o valor fechado: igual até 1 centavo, acima ou abaixo; sem um dos dois, nada", () => {
    expect(divergenciaContrato(480000.004, 480000)).toEqual({ situacao: "IGUAL", diferenca: 0 });
    expect(divergenciaContrato(481250, 480000)).toEqual({ situacao: "MAIOR", diferenca: 1250 });
    expect(divergenciaContrato(470000, 480000)).toEqual({ situacao: "MENOR", diferenca: -10000 });
    expect(divergenciaContrato(null, 480000)).toBeNull();
    expect(divergenciaContrato(470000, null)).toBeNull();
    expect(sp(textoDivergencia(divergenciaContrato(481250, 480000)))).toBe("O total da planilha está R$ 1.250,00 acima do valor fechado.");
    expect(sp(textoDivergencia(divergenciaContrato(470000, 480000)))).toBe("O total da planilha está R$ 10.000,00 abaixo do valor fechado.");
    expect(textoDivergencia(divergenciaContrato(480000, 480000))).toBeNull();
  });
});

describe("a grade ao salvar", () => {
  const item = (extra: Record<string, unknown> = {}) => ({ descricao: "Split hi-wall 12.000 BTU/h", quantidade: "40", valorUnitario: "2.890,00", ...extra });
  it("aceita o número como texto pt-BR; vazio vira 0; textos aparados e vazios viram null", () => {
    const r = itemGradeSchema.parse(item({ codigo: "  3.1 ", unidade: " ", etapaId: "" }));
    expect(r).toMatchObject({ codigo: "3.1", unidade: null, etapaId: null, quantidade: 40, valorUnitario: 2890, pessoas: null, dias: null, custoDiaOrigem: null });
    expect(itemGradeSchema.parse(item({ quantidade: "", valorUnitario: null }))).toMatchObject({ quantidade: 0, valorUnitario: 0 });
  });
  it("erro no campo: descrição, nome do capítulo, quantidade e valor negativos ou inválidos", () => {
    const r = planilhaGradeSchema.safeParse({ base: null, capitulos: [{ nome: " ", itens: [item({ descricao: "" }), item({ quantidade: "-1" }), item({ valorUnitario: "abc" })] }] });
    expect(r.success).toBe(false);
    const erros = Object.fromEntries(r.error!.issues.map((i) => [i.path.join("."), i.message]));
    expect(erros).toEqual({
      "capitulos.0.nome": MSG_NOME_CAPITULO, "capitulos.0.itens.0.descricao": MSG_DESCRICAO,
      "capitulos.0.itens.1.quantidade": "Quantidade inválida. Confira o campo.", "capitulos.0.itens.2.valorUnitario": "Valor inválido. Confira o campo.",
    });
  });
  it(`até ${MAX_ITENS_PLANILHA} itens na planilha inteira (somando os capítulos)`, () => {
    const cap = (n: number) => ({ nome: "Equipamentos", itens: Array.from({ length: n }, () => item()) });
    expect(planilhaGradeSchema.safeParse({ base: "x", capitulos: [cap(1500), cap(1500)] }).success).toBe(true);
    const r = planilhaGradeSchema.safeParse({ base: "x", capitulos: [cap(1500), cap(1501)] });
    expect(r.error!.issues[0]).toMatchObject({ path: ["capitulos"], message: `Até ${MAX_ITENS_PLANILHA} itens por planilha.` });
  });
  it("mão de obra: com pessoas e dias, a quantidade é pessoas × dias", () => {
    const i = itemGradeSchema.parse(item({ pessoas: "3", dias: "12,5", quantidade: "1" }));
    expect(normalizarItem(i).quantidade).toBe(37.5);
    expect(normalizarItem(itemGradeSchema.parse(item({ pessoas: "3" }))).quantidade).toBe(40);
  });
});

describe("a trilha do que mudou de valor", () => {
  const a = [
    { id: "i1", descricao: "Duto em chapa", quantidade: 120, valorUnitario: 185.5 },
    { id: "i2", descricao: "Grelha", quantidade: 24, valorUnitario: 312.4 },
    { id: "i3", descricao: "Carga de gás", quantidade: 18, valorUnitario: 140 },
  ];
  it("novo, excluído, quantidade e unitário alterados, e o total", () => {
    const d = [
      { id: "i1", descricao: "Duto em chapa", quantidade: 130, valorUnitario: 185.5 },
      { id: "i2", descricao: "Grelha 625x625", quantidade: 24, valorUnitario: 300 },
      { id: "n1", descricao: "Suporte", quantidade: 40, valorUnitario: 75, novo: true },
    ];
    expect(diferencasDeValor(a, d).map(sp)).toEqual([
      "Duto em chapa: quantidade 120 → 130",
      "Grelha 625x625: valor unitário R$ 312,40 → R$ 300,00",
      "Item novo: Suporte (40 × R$ 75,00)",
      "Item excluído: Carga de gás (R$ 2.520,00)",
      "Total: R$ 32.277,60 → R$ 34.315,00",
    ]);
  });
  it("só descrição, código ou ordem: nada (não muda valor)", () => {
    expect(diferencasDeValor(a, [...a].reverse().map((i) => ({ ...i, descricao: `${i.descricao} (revisado)` })))).toEqual([]);
  });
  it("muitas alterações: as 30 primeiras e o resto contado; o total sempre", () => {
    const antes = Array.from({ length: 40 }, (_, k) => ({ id: `i${k}`, descricao: `Item ${k}`, quantidade: 1, valorUnitario: 10 }));
    const r = diferencasDeValor(antes, antes.map((i) => ({ ...i, quantidade: 2 })));
    expect(r).toHaveLength(32);
    expect(r[30]).toBe("e mais 10 alterações");
    expect(sp(r[31])).toBe("Total: R$ 400,00 → R$ 800,00");
  });
});

describe("importar do Excel", () => {
  const planilha = [
    ["Planilha orçamentária (fictícia)"],
    [],
    ["Item", "Descrição", "Und", "Quant.", "Preço unitário", "Preço total"],
    ["1", "DUTOS E DIFUSÃO"],
    ["1.1", "Duto em chapa galvanizada", "m²", 120, 185.5, 22260],
    ["1.2", "Isolamento", "m²", 1.234, 100, 123.4],
    ["", "Subtotal", "", "", "", "22383,40"],
    [],
    ["2", "EQUIPAMENTOS"],
    ["2.1", "Split 12.000 BTU/h", "un", "40", "2.890,00", "115.600,00"],
    ["2.2", "", "un", "2", "100", ""],
    ["2.3", "Cassete", "un", "seis", "9800", ""],
    ["2.4", "Carga de gás", "kg", "18", "140", "2600"],
    ["2.5", "Condensadora", "un", "2", "-5", ""],
    ["2.6", "Suporte", "un", "2", "75", "xx"],
    ["", "TOTAL GERAL", "", "", "", "999"],
  ];
  it("acha o cabeçalho nas primeiras linhas e sugere a ligação pelos nomes (sem repetir coluna)", () => {
    const ic = acharCabecalho(planilha.map((l) => l.map(String)));
    expect(ic).toBe(2);
    expect(sugerirLigacao(planilha[ic].map(String))).toEqual({ codigo: 0, descricao: 1, unidade: 2, quantidade: 3, valorUnitario: 4, total: 5 });
    expect(sugerirLigacao(["Capítulo", "Cód.", "Discriminação dos serviços", "Unid", "Qtde", "Valor unitário (R$)", "Valor total"]))
      .toEqual({ capitulo: 0, codigo: 1, descricao: 2, unidade: 3, quantidade: 4, valorUnitario: 5, total: 6 });
    expect(acharCabecalho([["sem"], ["nada"]])).toBe(0);
  });
  it("capítulo pela linha só com descrição; itens; total e vazias ignorados; erro por linha com o número original", () => {
    const r = interpretarLinhas(planilha.slice(3), sugerirLigacao(planilha[2].map(String)), 4);
    expect(r.linhas.map((l) => [l.linha, l.tipo, l.capitulo, l.codigo, l.descricao, l.quantidade, l.valorUnitario])).toEqual([
      [4, "CAPITULO", "DUTOS E DIFUSÃO", "1", "DUTOS E DIFUSÃO", 0, 0],
      [5, "ITEM", "DUTOS E DIFUSÃO", "1.1", "Duto em chapa galvanizada", 120, 185.5],
      [6, "ITEM", "DUTOS E DIFUSÃO", "1.2", "Isolamento", 1.234, 100], // célula numérica do Excel: 1,234 (não mil)
      [9, "CAPITULO", "EQUIPAMENTOS", "2", "EQUIPAMENTOS", 0, 0],
      [10, "ITEM", "EQUIPAMENTOS", "2.1", "Split 12.000 BTU/h", 40, 2890],
    ]);
    expect(r.erros.map((e) => [e.linha, e.campo, sp(e.mensagem)])).toEqual([
      [11, "descricao", "Linha sem descrição."],
      [12, "quantidade", 'Quantidade inválida: "seis".'],
      [13, "total", "O total (R$ 2.600,00) não confere com quantidade × unitário (R$ 2.520,00)."],
      [14, "valorUnitario", 'Valor unitário inválido: "-5".'],
      [15, "total", 'Total inválido: "xx".'],
    ]);
    expect([r.ignoradas, r.total]).toEqual([3, 137983.4]);
  });
  it("com a coluna Capítulo ligada, ela manda; o item sem capítulo vai para 'Itens importados'; capítulo vazio some", () => {
    const linhas = [["Elétrica", "4.1", "Circuito dedicado", "un", "40", "180"], ["", "4.2", "Dreno", "m", "1.250", "12,40"], ["Mão de obra", "", "Comissionamento", "vb", "", ""]];
    const r = interpretarLinhas(linhas, { capitulo: 0, codigo: 1, descricao: 2, unidade: 3, quantidade: 4, valorUnitario: 5 });
    expect(r.linhas.every((l) => l.tipo === "ITEM")).toBe(true);
    const caps = capitulosDaImportacao(r.linhas);
    expect(caps.map((c) => [c.nome, c.itens.map((i) => [i.descricao, i.quantidade, i.valorUnitario])])).toEqual([
      ["Elétrica", [["Circuito dedicado", 40, 180]]],
      ["Itens importados", [["Dreno", 1250, 12.4]]],
      ["Mão de obra", [["Comissionamento", 0, 0]]],
    ]);
    expect(capitulosDaImportacao([{ linha: 2, tipo: "CAPITULO", capitulo: "Vazio", codigo: "9", descricao: "Vazio", unidade: null, quantidade: 0, valorUnitario: 0 }])).toEqual([]);
  });
  it("a ligação por nome de coluna (a tela de ligar colunas) e de volta", () => {
    const cab = ["Item", "Serviço", "Qtd", "Preço"];
    const l = ligacaoPorNomes(cab, { descricao: "Serviço", quantidade: "Qtd", valorUnitario: "Preço", codigo: null, unidade: "Não existe" });
    expect(l).toEqual({ descricao: 1, quantidade: 2, valorUnitario: 3 });
    expect(ligadasPorNome(cab, l)).toEqual({ capitulo: null, codigo: null, descricao: "Serviço", unidade: null, quantidade: "Qtd", valorUnitario: "Preço", total: null });
  });
});

describe("colar várias linhas na grade", () => {
  it("TAB separa colunas a partir da coluna onde se colou; linhas vazias e o \\r do Excel saem; o que passa da última coluna é ignorado", () => {
    expect(lerColagem("1.1\tDuto\tm²\t120\t185,50\r\n1.2\tGrelha\tun\t24\t312,40\r\n\r\n")).toEqual([
      { codigo: "1.1", descricao: "Duto", unidade: "m²", quantidade: "120", valorUnitario: "185,50" },
      { codigo: "1.2", descricao: "Grelha", unidade: "un", quantidade: "24", valorUnitario: "312,40" },
    ]);
    expect(lerColagem("40\t2.890,00\tsobra", "quantidade")).toEqual([{ quantidade: "40", valorUnitario: "2.890,00" }]);
    expect(lerColagem("Só a descrição", "descricao")).toEqual([{ descricao: "Só a descrição" }]);
  });
});
