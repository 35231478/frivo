/**
 * Configurar DRE e Configurar Visão de caixa (diferenças do Conta Azul, linhas 137 a 140), regras puras: a estrutura da
 * empresa na montagem, o que vale sem configuração, a linha excluída, os totais, as mudanças da tela, o corpo da rota e
 * as engrenagens dos títulos.
 */
import { describe, expect, it } from "vitest";
import {
  ESTRUTURA_PADRAO, ROTULO_RESULTADO_DRE, ROTULO_SECAO_DRE, linhasDoTotal, montarDre, secaoDaCategoria, secaoDoGrupo,
  type CategoriaDre, type MovimentoDre,
} from "@/lib/financeiro/dre";
import {
  configDoLegado, configPadrao, criarGrupo, criarItem, estruturaParaTela, excluirGrupo, excluirItem, lerConfigDre, limparConfig, moverCategorias, moverGrupo,
  moverItem, planoConfigurado, renomearGrupo, renomearItem, schemaConfigDre, type ConfigDre,
} from "@/lib/financeiro/dre-config";
import { SEM_FILTRO_DRE, filtrarMovimentosDre, filtrosDreDaUrl, hrefDreFiltrada, movimentosDaCelula, opcoesDaDre, ordensDreDaUrl, type ParamsDre } from "@/lib/financeiro/dre-filtros";

const PLANO: (CategoriaDre & { tipo: string | null })[] = [
  { id: "g301", nome: "Receitas de serviços", tipo: "RECEITA", grupo: true, codigo: "3.01" },
  { id: "g402", nome: "Custos dos serviços", tipo: "DESPESA", grupo: true, codigo: "4.02" },
  { id: "g404", nome: "Despesas administrativas", tipo: "DESPESA", grupo: true, codigo: "4.04" },
  { id: "serv", nome: "Manutenção", tipo: "RECEITA", grupoId: "g301" },
  { id: "mat", nome: "Materiais aplicados", tipo: "DESPESA", grupoId: "g402" },
  { id: "frete", nome: "Frete", tipo: "DESPESA", grupoId: "g402" },
  { id: "aluguel", nome: "Aluguel do galpão", tipo: "DESPESA", grupoId: "g404" },
  { id: "juros", nome: "Juros do cartão", tipo: "DESPESA" },
];
const mov = (tipo: "ENTRADA" | "SAIDA", valor: number, categoriaId: string, dia = "2026-03-10"): MovimentoDre => ({ tipo, dia, valor, categoriaId });
const MOVS = [mov("ENTRADA", 10000, "serv"), mov("SAIDA", 3000, "mat"), mov("SAIDA", 500, "frete"), mov("SAIDA", 1000, "aluguel"), mov("SAIDA", 200, "juros")];

const montar = (c: ConfigDre) => montarDre({ ano: 2026, movimentos: MOVS, itens: c.itens, categorias: planoConfigurado(PLANO, c) });
const resumo = (c: ConfigDre) => montar(c).linhas.map((l) => (l.tipo === "resultado" ? `${l.rotulo}: ${l.valores[12]}` : `${l.secao.rotulo}: ${l.secao.valores[12]}`));
const secao = (c: ConfigDre, id: string) => montar(c).linhas.flatMap((l) => (l.tipo === "secao" && l.secao.secao === id ? [l.secao] : []))[0];

describe("sem configuração, a DRE de antes", () => {
  it("a estrutura do sistema dá os mesmos rótulos, com o número pela posição", () => {
    expect(montar(configPadrao()).linhas.map((l) => (l.tipo === "resultado" ? l.rotulo : l.secao.rotulo))).toEqual([
      ROTULO_SECAO_DRE.RECEITA_BRUTA, ROTULO_RESULTADO_DRE.RECEITA_BRUTA_TOTAL, ROTULO_SECAO_DRE.DEDUCOES, ROTULO_RESULTADO_DRE.RECEITA_LIQUIDA,
      ROTULO_SECAO_DRE.CUSTOS, ROTULO_RESULTADO_DRE.LUCRO_BRUTO, ROTULO_SECAO_DRE.DESPESAS_OPERACIONAIS, ROTULO_RESULTADO_DRE.RESULTADO_OPERACIONAL,
      ROTULO_SECAO_DRE.RECEITAS_FINANCEIRAS, ROTULO_RESULTADO_DRE.RESULTADO_COM_RECEITAS_FINANCEIRAS, ROTULO_SECAO_DRE.DESPESAS_FINANCEIRAS, ROTULO_RESULTADO_DRE.RESULTADO_FINANCEIRO,
      ROTULO_SECAO_DRE.OUTRAS_RECEITAS, ROTULO_RESULTADO_DRE.RESULTADO_COM_OUTRAS_RECEITAS, ROTULO_SECAO_DRE.OUTRAS_DESPESAS, ROTULO_RESULTADO_DRE.RESULTADO_LIQUIDO,
    ]);
  });
  it("quem vale: a linha da categoria, a do grupo e o código do grupo; valor inválido não conta", () => {
    expect(secaoDaCategoria(null, { codigo: "4.02" }, "SAIDA")).toBe("CUSTOS");
    expect(secaoDaCategoria({ linhaDre: null }, { codigo: "4.02", linhaDre: "DESPESAS_OPERACIONAIS" }, "SAIDA")).toBe("DESPESAS_OPERACIONAIS");
    expect(secaoDaCategoria({ linhaDre: "DEDUCOES" }, { codigo: "4.02", linhaDre: "DESPESAS_OPERACIONAIS" }, "SAIDA")).toBe("DEDUCOES");
    expect(secaoDaCategoria({ linhaDre: "LUCRO" }, { codigo: "4.02", linhaDre: "XX" }, "SAIDA")).toBe("CUSTOS");
    expect(secaoDaCategoria(null, null, "ENTRADA")).toBe(secaoDoGrupo(null, "ENTRADA"));
    const c = moverCategorias(moverCategorias(configPadrao(), ["g402"], { linha: "DESPESAS_OPERACIONAIS" }), ["mat"], { linha: "CUSTOS" });
    expect([secao(c, "CUSTOS").valores[12], secao(c, "DESPESAS_OPERACIONAIS").valores[12]]).toEqual([-3000, -1500]);
  });
  it("empréstimo recebido e aporte ficam fora do resultado, como a devolução; a escolha da empresa vale mais", () => {
    const plano: typeof PLANO = [...PLANO,
      { id: "g303", nome: "Outras Receitas e Entradas", tipo: "RECEITA", grupo: true, codigo: "3.03" }, { id: "g502", nome: "Empréstimos e Financiamentos", tipo: "DESPESA", grupo: true, codigo: "5.02" },
      { id: "banco", nome: "Empréstimos de Bancos", tipo: "RECEITA", grupoId: "g303" }, { id: "capital", nome: "Integralização de Capital Social", tipo: "RECEITA", grupoId: "g303" },
      { id: "multa", nome: "Multas recebidas", tipo: "RECEITA", grupoId: "g303" }, { id: "principal", nome: "Empréstimos de Bancos", tipo: "DESPESA", grupoId: "g502" },
    ];
    const movimentos = [...MOVS, mov("ENTRADA", 60000, "banco"), mov("ENTRADA", 7000, "capital"), mov("ENTRADA", 80, "multa"), mov("SAIDA", 5000, "principal")];
    const valores = (c: ConfigDre) => {
      const linhas = montarDre({ ano: 2026, movimentos, itens: c.itens, categorias: planoConfigurado(plano, c) }).linhas;
      return ["OUTRAS_RECEITAS", "RESULTADO_LIQUIDO", "FORA"].map((id) => { const l = linhas.find((x) => (x.tipo === "secao" ? x.secao.secao : x.resultado) === id)!; return (l.tipo === "secao" ? l.secao : l).valores[12]; });
    };
    // 10.000 − 3.000 − 500 − 1.000 − 200 + 80 de multa; fora: 60.000 + 7.000 − 5.000
    expect(valores(configPadrao())).toEqual([80, 5380, 62000]);
    const escolhida = moverCategorias(configPadrao(), ["banco"], { linha: "OUTRAS_RECEITAS" });
    expect(valores(escolhida)).toEqual([60080, 65380, 2000]);
    const nomes = (c: ConfigDre) => estruturaParaTela(c, plano).find((t) => t.item.id === "FORA")!.grupos.flatMap((g) => g.categorias.map((x) => x.id)).sort();
    expect([nomes(configPadrao()), nomes(escolhida)]).toEqual([["banco", "capital", "principal"], ["capital", "principal"]]);
    // Categoria própria da empresa com o mesmo nome, em outro grupo: segue o grupo dela
    expect(secaoDaCategoria({ nome: "Empréstimos de Bancos" }, { codigo: "3.01" }, "ENTRADA")).toBe("RECEITA_BRUTA");
  });
  it("o que a empresa já tinha gravado (a linha da categoria e os grupos) vira a configuração inicial", () => {
    const antigo = PLANO.map((x) => (x.id === "g404" ? { ...x, linhaDre: "CUSTOS" } : x.id === "juros" ? { ...x, dreGrupoId: "p1" } : x.id === "frete" ? { ...x, linhaDre: "LUCRO", dreGrupoId: "sumiu" } : x));
    const c = configDoLegado(antigo, [{ id: "p2", secao: "CUSTOS", nome: "Logística", ordem: 1 }, { id: "p1", secao: "CUSTOS", nome: "Financeiro da obra", ordem: 0 }]);
    expect(c.linhaDe).toEqual({ g404: "CUSTOS" });
    expect(c.grupoDe).toEqual({ juros: "p1" });
    expect(c.grupos.map((g) => g.id)).toEqual(["p1", "p2"]);
    expect(secao(c, "CUSTOS").grupos.map((g) => [g.rotulo, g.valores[12]])).toEqual([["03.1 Financeiro da obra", -200], ["03.2 Custos dos serviços", -3500], ["03.3 Despesas administrativas", -1000]]);
    expect(schemaConfigDre.safeParse(c).success).toBe(true);
  });
});

describe("a estrutura da empresa", () => {
  it("criar, renomear e mover linhas e totais: o número segue a posição e o total soma as linhas de cima", () => {
    let c = criarItem(configPadrao(), "linha", "  Despesas com obra ", "obra", "CUSTOS");
    c = criarItem(c, "total", "Margem de contribuição", "margem", "obra");
    c = renomearItem(c, "RECEITA_BRUTA", "Receita das obras");
    c = moverCategorias(c, ["frete"], { linha: "obra" });
    expect(resumo(c).slice(0, 9)).toEqual([
      "01 Receita das obras: 10000", "01T Receita bruta: 10000", "02 Deduções da receita bruta: 0", "02T Receita líquida: 10000",
      "03 Custos dos serviços e das vendas: -3000", "04 Despesas com obra: -500", "04T Margem de contribuição: 6500", "04T Lucro bruto: 6500", "05 Despesas operacionais: -1000",
    ]);
    // O total sobe: passa a somar menos linhas; o resultado do ano não muda
    c = moverItem(c, "margem", "cima");
    expect(resumo(c)[5]).toBe("03T Margem de contribuição: 7000");
    expect(moverItem(c, "RECEITA_BRUTA", "cima")).toBe(c);
    c = moverItem(c, "obra", { lugarDe: "RECEITA_BRUTA" });
    expect(resumo(c)[0]).toBe("01 Despesas com obra: -500");
    expect(resumo(c).at(-1)).toBe("09T Resultado líquido: 5300");
  });

  it("linha excluída: a categoria escolhida volta ao automático; a sem lugar vai para Não classificados, antes do último total", () => {
    let c = moverCategorias(configPadrao(), ["frete"], { linha: "DEDUCOES" });
    c = excluirItem(c, "DEDUCOES");
    expect(c.linhaDe).toEqual({});
    expect(secao(c, "CUSTOS").valores[12]).toBe(-3500);
    c = excluirItem(c, "CUSTOS");
    expect(resumo(c).slice(-2)).toEqual(["Não classificados: -3500", "06T Resultado líquido: 5300"]);
    expect([...linhasDoTotal("RESULTADO_LIQUIDO", c.itens)!]).toContain("NAO_CLASSIFICADOS");
    expect([...linhasDoTotal("LUCRO_BRUTO", c.itens)!]).not.toContain("NAO_CLASSIFICADOS");
    // Sem nenhum total, a linha fica no fim
    const semTotais = c.itens.filter((i) => i.tipo === "total").reduce((x, i) => excluirItem(x, i.id), c);
    expect(resumo(semTotais).at(-1)).toBe("Não classificados: -3500");
  });

  it("as retenções, as perdas e os encargos do sistema também caem em Não classificados quando a linha deles sai", async () => {
    const { categoriasDeRetencao } = await import("@/lib/financeiro/relatorio-retencoes");
    const c = excluirItem(configPadrao(), "DEDUCOES");
    const cats = categoriasDeRetencao();
    const id = cats.find((x) => !x.grupo)!.id;
    const d = montarDre({ ano: 2026, movimentos: [mov("SAIDA", 50, id)], itens: c.itens, categorias: [...planoConfigurado(PLANO, c), ...cats] });
    expect(d.linhas.filter((l) => l.tipo === "secao" && l.secao.valores[12]).map((l) => l.tipo === "secao" && l.secao.secao)).toEqual(["NAO_CLASSIFICADOS"]);
  });

  it("grupos próprios: criar, mover dentro da linha e para outra, renomear e excluir", () => {
    let c = criarGrupo(criarGrupo(configPadrao(), "CUSTOS", " Logística ", "log"), "CUSTOS", "Peças", "pecas");
    c = moverCategorias(moverCategorias(c, ["frete"], { grupo: "log" }), ["mat"], { grupo: "pecas" });
    expect(secao(c, "CUSTOS").grupos.map((g) => g.rotulo)).toEqual(["03.1 Logística", "03.2 Peças"]);
    c = moverGrupo(c, "pecas", "cima");
    expect(secao(c, "CUSTOS").grupos.map((g) => g.rotulo)).toEqual(["03.1 Peças", "03.2 Logística"]);
    expect(moverGrupo(c, "pecas", "cima")).toBe(c);
    c = renomearGrupo(moverGrupo(c, "log", { linha: "DESPESAS_OPERACIONAIS" }), "log", "Transporte");
    expect(secao(c, "DESPESAS_OPERACIONAIS").grupos.map((g) => [g.rotulo, g.valores[12]])).toEqual([["04.1 Transporte", -500], ["04.2 Despesas administrativas", -1000]]);
    c = excluirGrupo(c, "log");
    expect(secao(c, "CUSTOS").grupos.map((g) => [g.rotulo, g.valores[12]])).toEqual([["03.1 Peças", -3000], ["03.2 Custos dos serviços", -500]]);
    // A linha com grupo próprio sai junto com ele
    expect(excluirItem(c, "CUSTOS").grupos).toEqual([]);
  });

  it("mover uma categoria para o automático limpa a escolha dela", () => {
    const c = moverCategorias(configPadrao(), ["juros", "mat"], { linha: "DESPESAS_FINANCEIRAS" });
    expect(moverCategorias(c, ["juros"], null).linhaDe).toEqual({ mat: "DESPESAS_FINANCEIRAS" });
  });
});

describe("a tela e a rota", () => {
  it("cada categoria aparece na mesma linha que a DRE usa", () => {
    let c = criarGrupo(criarItem(configPadrao(), "linha", "Obras", "obra"), "obra", "Peças", "pecas");
    c = excluirItem(moverCategorias(moverCategorias(c, ["mat"], { grupo: "pecas" }), ["juros"], { linha: "FORA" }), "DESPESAS_OPERACIONAIS");
    const tela = estruturaParaTela(c, PLANO);
    const naTela = Object.fromEntries(tela.flatMap((i) => i.grupos.flatMap((g) => g.categorias.map((x) => [x.id, i.item.id]))));
    const naDre = Object.fromEntries(montar(c).linhas.flatMap((l) => (l.tipo === "secao" ? l.secao.grupos.flatMap((g) => g.categorias.map((x) => [x.id.split(":").at(-1), l.secao.secao])) : [])));
    expect(naTela).toEqual(naDre);
    expect(naTela).toEqual({ serv: "RECEITA_BRUTA", mat: "obra", frete: "CUSTOS", aluguel: "NAO_CLASSIFICADOS", juros: "FORA" });
    expect(tela.map((i) => i.item.id).slice(-2)).toEqual(["NAO_CLASSIFICADOS", "FORA"]);
  });

  it("o corpo confere nome, repetição e ligação com linha ou grupo que não existe", () => {
    const erro = (c: unknown) => { const r = schemaConfigDre.safeParse(c); return r.success ? null : r.error.issues[0].message; };
    const p = configPadrao();
    expect(erro(p)).toBeNull();
    expect(erro({ ...p, itens: [] })).toBe("Informe ao menos uma linha.");
    expect(erro({ ...p, itens: p.itens.filter((i) => i.tipo === "total") })).toBe("Informe ao menos uma linha.");
    expect(erro(renomearItem(p, "CUSTOS", "  "))).toBe("Informe o nome.");
    expect(erro(renomearItem(p, "CUSTOS", "RECEITAS operacionais"))).toBe("Há linhas ou totais com o mesmo nome.");
    expect(erro(criarGrupo(criarGrupo(p, "CUSTOS", "A", "1"), "CUSTOS", "a", "2"))).toBe("Há grupos com o mesmo nome na mesma linha.");
    expect(erro({ ...p, linhaDe: { mat: "sumiu" } })).toBe("Há categoria ou grupo numa linha que não existe mais.");
    expect(erro({ ...p, grupoDe: { mat: "sumiu" } })).toBe("Há categoria ou grupo numa linha que não existe mais.");
    expect(erro({ ...p, empresaId: "x" })).toBeTruthy();
    expect(lerConfigDre({ itens: "x" })).toBeNull();
    expect(lerConfigDre(p)).toEqual(p);
    expect(limparConfig({ ...p, linhaDe: { mat: "CUSTOS", apagada: "CUSTOS" } }, PLANO).linhaDe).toEqual({ mat: "CUSTOS" });
    expect(ESTRUTURA_PADRAO).toHaveLength(16);
  });
});

describe("as engrenagens dos títulos (linha 137)", () => {
  const p: ParamsDre = { ano: 2026, periodicidade: "trimestral", por: "competencia", ...SEM_FILTRO_DRE };
  const movs = [...MOVS, mov("ENTRADA", 700, "serv", "2026-05-02")];

  it("as listas: as linhas na ordem da estrutura, os períodos e as categorias com movimento", () => {
    const o = opcoesDaDre(movs, PLANO, [], ESTRUTURA_PADRAO, p);
    expect(o.linhas.map((x) => x.rotulo)).toEqual(["01 Receitas operacionais", "03 Custos dos serviços e das vendas", "04 Despesas operacionais", "08 Outras despesas não operacionais"]);
    expect(o.meses).toEqual([{ valor: "01", rotulo: "jan a mar/2026" }, { valor: "04", rotulo: "abr a jun/2026" }]);
    expect(o.categorias.map((x) => x.rotulo)).toEqual(["Aluguel do galpão", "Frete", "Juros do cartão", "Manutenção", "Materiais aplicados"]);
  });
  it("filtram a tabela, os totais e os lançamentos do valor; vão na URL e voltam", () => {
    const valor = (f: Partial<ParamsDre>) => filtrarMovimentosDre(movs, { ...p, ...f }, PLANO).map((m) => m.valor);
    expect(valor({ linhas: ["CUSTOS"] })).toEqual([3000, 500]);
    expect(valor({ categorias: ["frete", "juros"] })).toEqual([500, 200]);
    expect(valor({ meses: ["04"] })).toEqual([700]);
    const q: ParamsDre = { ...p, linhas: ["CUSTOS"], meses: ["01", "04"], categorias: ["frete"], ordemMes: "za", ordemLinha: "za", ordemCategoria: "valor" };
    const sp = Object.fromEntries(new URLSearchParams(hrefDreFiltrada("competencia", q).split("?")[1]));
    expect({ ...filtrosDreDaUrl(sp), ...ordensDreDaUrl(sp) }).toEqual({ grupos: null, centros: null, pessoas: null, linhas: ["CUSTOS"], meses: ["01", "04"], categorias: ["frete"], ordemMes: "za", ordemLinha: "za", ordemCategoria: "valor" });
    expect(hrefDreFiltrada("competencia", { ...p, ordemMes: "az", ordemLinha: "az", ordemCategoria: "az" })).not.toContain("ordem");
  });
  it("o total da empresa abre os lançamentos das linhas de cima dele", () => {
    const c = criarItem(configPadrao(), "total", "Margem", "margem", "CUSTOS");
    const lista = movimentosDaCelula(movs, planoConfigurado(PLANO, c), { linha: "margem", coluna: null, ano: 2026, periodicidade: "mensal", itens: c.itens });
    expect(lista.map((m) => m.valor)).toEqual([10000, 3000, 500, 700]);
  });
});
