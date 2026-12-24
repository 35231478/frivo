/**
 * Frente E, itens 5 e 13 — as regras puras: as séries do gráfico (seis com cor e "Outros", a cor segue a série), a
 * análise por centros (rateio já dividido, sem centro, filtro, centavos) e a de categorias mês a mês, e as tabelas do
 * Exportar.
 */
import { describe, expect, it } from "vitest";
import { seriesCategorias, serieOutros } from "@/lib/ui/tokens";
import { ID_OUTROS, eixoDasBarras, eixoDasLinhas, seriesDoGrafico } from "@/lib/relatorios/grafico-mensal";
import { hrefCentros, montarAnaliseCentros, seriesCentros, tabelaCentros, arquivoCentros, type RegistroCentro } from "@/lib/financeiro/centros-analise";
import { hrefCategoriasMes, montarCategoriasMensal, tabelaCategoriasMes, arquivoCategoriasMes } from "@/lib/financeiro/categorias-mensal";

const s = (id: string, ...valores: number[]) => ({ id, nome: `Série ${id}`, valores });

describe("O gráfico mês a mês", () => {
  it("as seis de maior volume com cor própria e o resto em Outros (cinza), somado mês a mês", () => {
    const series = ["a", "b", "c", "d", "e", "f", "g", "h"].map((id, i) => s(id, i + 1, -(i + 1)));
    const g = seriesDoGrafico(series, "Outros");
    expect(g.map((x) => x.id)).toEqual(["c", "d", "e", "f", "g", "h", ID_OUTROS]);
    expect(g.at(-1)).toMatchObject({ nome: "Outros", cor: serieOutros, valores: [3, -3] });
    expect(new Set(g.slice(0, 6).map((x) => x.cor)).size).toBe(6);
    for (const x of g.slice(0, 6)) expect(seriesCategorias).toContain(x.cor);
  });

  it("a cor segue a série: tirar uma não repinta as outras; série sem valor some", () => {
    const todas = seriesDoGrafico([s("a", 5), s("b", 4), s("c", 3)], "Outros");
    const sem = seriesDoGrafico([s("a", 5), s("c", 3), s("z", 0)], "Outros");
    expect(sem.map((x) => x.id)).toEqual(["a", "c"]);
    expect(sem.find((x) => x.id === "a")!.cor).toBe(todas.find((x) => x.id === "a")!.cor);
  });

  it("o eixo das linhas tem o zero e o sinal; o das barras vai do zero à maior soma do mês", () => {
    const l = eixoDasLinhas([s("a", 7200, 4000), s("b", 7800, -1000)]);
    expect(l.piso).toBeLessThan(0);
    expect(l.marcas).toContain(0);
    expect(l.topo).toBeGreaterThanOrEqual(7800);
    const b = eixoDasBarras([s("a", 100, 50), s("b", 300, 10)]);
    expect(b.piso).toBe(0);
    expect(b.topo).toBeGreaterThanOrEqual(400);
  });
});

describe("Análise por centros de custo", () => {
  const centros = [{ id: "a", nome: "Obra Alfa", ativo: true }, { id: "b", nome: "Obra Beta", ativo: false }, { id: "x", nome: "Sem uso", ativo: true }];
  const movimentos = [
    { tipo: "ENTRADA" as const, dia: "2026-03-10", valor: 1000.1, categoriaId: "r", centroCustoId: "a" },
    { tipo: "ENTRADA" as const, dia: "2026-03-11", valor: 0.2, categoriaId: "r", centroCustoId: "a" },
    { tipo: "SAIDA" as const, dia: "2026-04-01", valor: 300, categoriaId: "d", centroCustoId: "b" },
    { tipo: "SAIDA" as const, dia: "2026-04-02", valor: 50, categoriaId: "d", centroCustoId: "outra-empresa" },
    { tipo: "SAIDA" as const, dia: "2026-06-01", valor: 999, categoriaId: "d", centroCustoId: "a" }, // fora dos meses
  ];
  const registros: RegistroCentro[] = movimentos.map((m) => ({ m }));
  const categorias = [{ id: "r", nome: "Serviços" }, { id: "d", nome: "Peças" }];
  const meses = ["2026-03", "2026-04"];

  it("os centros pelo nome, Sem centro no fim; centro desconhecido vai para Sem centro; sem erro de centavos", () => {
    const a = montarAnaliseCentros({ registros, centros, meses, categorias });
    expect(a.linhas.map((l) => [l.nome, l.receitas, l.despesas, l.saldo, l.margem, l.saldoMes])).toEqual([
      ["Obra Alfa", 1000.3, 0, 1000.3, 100, [1000.3, 0]],
      ["Obra Beta", 0, 300, -300, null, [0, -300]],
      ["Sem centro de custo", 0, 50, -50, null, [0, -50]],
    ]);
    expect(a.total).toEqual({ receitas: 1000.3, despesas: 350, saldo: 650.3, margem: 65 });
    expect(a.meses.map((m) => m.saldo)).toEqual([1000.3, -350]);
  });

  it("cada centro abre por categoria, com o em aberto, o vencido e o baixado; o a pagar em menos; as partes fecham no centro e no total", () => {
    const a = montarAnaliseCentros({ registros: [
      ...registros,
      { m: { tipo: "ENTRADA", dia: "2026-03-10", valor: 0, categoriaId: "r", centroCustoId: "a" }, situacao: { aberto: 30, vencido: 10, baixado: 100000, perda: 0 } },
      { m: { tipo: "SAIDA", dia: "2026-04-01", valor: 0, categoriaId: "d", centroCustoId: "a" }, situacao: { aberto: 10, vencido: 0, baixado: 1, perda: 0 } },
      { m: { tipo: "SAIDA", dia: "2026-04-01", valor: 0, categoriaId: null, categoria: "Texto antigo", centroCustoId: "x" }, situacao: { aberto: 500, vencido: 500, baixado: 0, perda: 0 } },
    ], centros, meses, categorias });
    expect(a.linhas.map((l) => [l.nome, l.situacao, l.categorias.map((c) => [c.nome, c.saldo, c.situacao.aberto])])).toEqual([
      ["Obra Alfa", { aberto: 0.2, vencido: 0.1, baixado: 999.99, perda: 0 }, [["Serviços", 1000.3, 0.3], ["Peças", 0, -0.1]]],
      ["Obra Beta", { aberto: 0, vencido: 0, baixado: 0, perda: 0 }, [["Peças", -300, 0]]],
      ["Sem uso", { aberto: -5, vencido: -5, baixado: 0, perda: 0 }, [["Texto antigo", 0, -5]]],
      ["Sem centro de custo", { aberto: 0, vencido: 0, baixado: 0, perda: 0 }, [["Peças", -50, 0]]],
    ]);
    expect(a.situacao).toEqual({ aberto: -4.8, vencido: -4.9, baixado: 999.99, perda: 0 });
    // O que está em aberto não entra no saldo da competência
    expect(a.total.saldo).toBe(650.3);
  });

  it("a cor do centro escolhido na pílula é a mesma de quando aparecem todos", () => {
    const todos = montarAnaliseCentros({ registros, centros, meses, categorias });
    const so = montarAnaliseCentros({ registros: registros.filter((r) => r.m.centroCustoId === "b"), centros, meses, categorias });
    expect(seriesCentros(so).map((x) => x.nome)).toEqual(["Obra Beta"]);
    expect(seriesCentros(so, todos.linhas.map((l) => l.id))[0].cor).toBe(seriesCentros(todos).find((x) => x.id === "b")!.cor);
  });

  it("o Exportar: o resumo (com o inativo marcado; despesas com menos, como na tela) e o saldo mensal; o endereço e o arquivo", () => {
    const a = montarAnaliseCentros({ registros, centros, meses, categorias });
    const t = tabelaCentros(a, { rotuloPeriodo: "Março a abril", arquivo: "x", base: "baixa", filtros: ["Conta: Banco Exemplo"] });
    expect(t.secoes[0].linhas.map((l) => l.celulas)).toEqual([
      ["Obra Alfa", 1000.3, 0, 1000.3, 100, 0, 0, 0], ["Serviços", 1000.3, 0, 1000.3, 100, 0, 0, 0],
      ["Obra Beta (inativo)", 0, -300, -300, null, 0, 0, 0], ["Peças", 0, -300, -300, null, 0, 0, 0],
      ["Sem centro de custo", 0, -50, -50, null, 0, 0, 0], ["Peças", 0, -50, -50, null, 0, 0, 0], ["Total", 1000.3, -350, 650.3, 65, 0, 0, 0],
    ]);
    expect(t.filtros).toEqual(["Período: Março a abril", "Pela baixa, com o rateio das contas", "Conta: Banco Exemplo"]);
    expect(t.secoes[1].colunas.map((c) => c.titulo)).toEqual(["Centro de custo", "mar/2026", "abr/2026", "Total"]);
    expect(t.secoes[1].linhas.at(-1)!.celulas).toEqual(["Total", 1000.3, -350, 650.3]);
    expect(hrefCentros({ base: "baixa", filtros: { f_centro: "a", f_conta: null }, periodo: "ano" }, "pdf")).toBe("/api/financeiro/relatorios/analise-centros?formato=pdf&base=baixa&f_centro=a&periodo=ano");
    expect(hrefCentros({ mes: "2026-03", base: "competencia" })).toBe("/financeiro/relatorios/analise-centros?mes=2026-03");
    expect(arquivoCentros({ de: "2026-01-01", ate: "2026-12-31" }, null)).toBe("centros-de-custo-2026");
  });
});

describe("Receitas e despesas por categoria, mês a mês", () => {
  const categorias = [{ id: "m", nome: "Manutenção", tipo: "RECEITA" }, { id: "i", nome: "Instalação", tipo: "RECEITA" }] as any;
  const lancamentos = [
    { dia: "2026-03-05", tipo: "ENTRADA" as const, valor: 100.1, categoriaId: "m" },
    { dia: "2026-04-05", tipo: "ENTRADA" as const, valor: 0.2, categoriaId: "m" },
    { dia: "2026-04-06", tipo: "ENTRADA" as const, valor: 300, categoriaId: "i" },
    { dia: "2026-04-07", tipo: "ENTRADA" as const, valor: 50, categoriaId: null },
    { dia: "2026-04-08", tipo: "SAIDA" as const, valor: 70, categoriaId: null },
  ];
  it("a maior primeiro, cada mês e a parte no total; o outro lado não entra", () => {
    const c = montarCategoriasMensal({ lancamentos, categorias, meses: ["2026-03", "2026-04"], tipo: "receitas" });
    expect(c.linhas.map((l) => [l.nome, l.valores, l.total, l.percentual])).toEqual([
      ["Instalação", [0, 300], 300, 66.6], ["Manutenção", [100.1, 0.2], 100.3, 22.3], ["Sem categoria", [0, 50], 50, 11.1],
    ]);
    expect(c.total).toBe(450.3);
    expect(c.meses.map((m) => m.total)).toEqual([100.1, 350.2]);
    const d = montarCategoriasMensal({ lancamentos, categorias, meses: ["2026-03", "2026-04"], tipo: "despesas" });
    expect(d.linhas.map((l) => [l.nome, l.total])).toEqual([["Sem categoria", 70]]);
  });

  it("o mesmo nome em receita e despesa: cada lado leva a sua categoria, e a linha com as duas não leva nenhuma", () => {
    const duas = [{ id: "d", nome: "Empréstimos", tipo: "DESPESA" }, { id: "r", nome: "Empréstimos", tipo: "RECEITA" }] as any;
    const id = (l: any[]) => montarCategoriasMensal({ lancamentos: l, categorias: duas, meses: ["2026-03"], tipo: "receitas" }).linhas.map((x) => [x.categoriaId, x.total]);
    const de = (categoriaId: string) => ({ dia: "2026-03-05", tipo: "ENTRADA" as const, valor: 10, categoriaId });
    expect(id([de("r"), de("r")])).toEqual([["r", 20]]);
    expect(id([de("r"), de("d")])).toEqual([[null, 20]]);
  });

  it("o Exportar e o endereço", () => {
    const c = montarCategoriasMensal({ lancamentos, categorias, meses: ["2026-03", "2026-04"], tipo: "receitas" });
    const t = tabelaCategoriasMes(c, { rotuloPeriodo: "2026", base: "vencimento", filtros: ["Conta: Banco Exemplo"], arquivo: "x" });
    expect(t.titulo).toBe("Receitas por categoria");
    expect(t.filtros).toEqual(["Período: 2026", "Pelo vencimento, com o rateio das contas", "Conta: Banco Exemplo"]);
    expect(t.secoes[0].linhas.at(-1)!.celulas).toEqual(["Total", 100.1, 350.2, 450.3, 100]);
    expect(hrefCategoriasMes({ tipo: "despesas", base: "vencimento", periodo: "ano" }, "csv")).toBe("/api/financeiro/relatorios/categorias-mensal?formato=csv&tipo=despesas&base=vencimento&periodo=ano");
    expect(hrefCategoriasMes({ tipo: "receitas", base: "baixa" })).toBe("/financeiro/relatorios/categorias-mensal");
    expect(arquivoCategoriasMes("despesas", { de: "2026-03-01", ate: "2026-04-30" }, null)).toBe("despesas-por-categoria-2026-03-01-a-2026-04-30");
  });
});

describe("Lançamentos por categoria e centro de custo (regras puras, centros-lancamentos.ts)", () => {
  it("a parte do rateio, Sem centro e Sem categoria no fim, os filtros, o endereço e o Exportar", async () => {
    const { montarLancamentosCentros, hrefLancamentosCentros, arquivoLancamentosCentros, tabelaLancamentosCentros } = await import("@/lib/financeiro/centros-lancamentos");
    const o = (contaId: string, valorConta: number) => ({ lista: "pagar" as const, contaId, numero: contaId, descricao: `Conta ${contaId}`, nome: "F", href: `/x/${contaId}`, valorConta });
    const l = montarLancamentosCentros({
      movimentos: [
        { tipo: "SAIDA", dia: "2026-03-02", valor: 60, categoriaId: "cA", centroCustoId: "c1", origem: o("p1", 100) },
        { tipo: "SAIDA", dia: "2026-03-02", valor: 40, categoriaId: "cA", centroCustoId: "c2", origem: o("p1", 100) },
        { tipo: "ENTRADA", dia: "2026-03-01", valor: 500, categoriaId: null, centroCustoId: null, origem: o("r1", 500) },
        { tipo: "ENTRADA", dia: "2026-03-05", valor: 0, categoriaId: "cA", centroCustoId: "c1" },
        { tipo: "ENTRADA", dia: "2026-03-05", valor: 10, categoriaId: "cA", centroCustoId: "outra-empresa" },
      ],
      categorias: [{ id: "cA", nome: "Aluguel" }], centros: [{ id: "c1", nome: "Obra 1" }, { id: "c2", nome: "Obra 2" }],
    });
    expect(l.linhas.map((x) => [x.centro, x.categoria, x.valor, x.rateado])).toEqual([
      ["Obra 1", "Aluguel", 60, true], ["Obra 2", "Aluguel", 40, true], ["Sem centro de custo", "Aluguel", 10, false], ["Sem centro de custo", "Sem categoria", 500, false],
    ]);
    expect(l.total).toEqual({ lancamentos: 4, rateados: 2, receitas: 510, despesas: 100, saldo: 410 });
    const so = montarLancamentosCentros({ movimentos: [{ tipo: "ENTRADA", dia: "2026-03-01", valor: 5, categoriaId: null, centroCustoId: null }], categorias: [], centros: [], tipo: "despesas" });
    expect([so.tipo, so.total.lancamentos]).toEqual(["despesas", 0]);
    expect(hrefLancamentosCentros({ filtros: { f_centro: "c1" }, mes: "2026-03", pagina: "2" })).toBe("/financeiro/relatorios/analise-centros?visao=lancamentos&f_centro=c1&mes=2026-03&pagina=2");
    expect(hrefLancamentosCentros({ tipo: "receitas" }, "csv")).toBe("/api/financeiro/relatorios/analise-centros?formato=csv&visao=lancamentos&tipo=receitas");
    expect(arquivoLancamentosCentros({ de: "2026-01-01", ate: "2026-12-31" }, null)).toBe("lancamentos-por-centro-de-custo-2026");
    const t = tabelaLancamentosCentros(l, { rotuloPeriodo: "mar/2026", arquivo: "x", base: "vencimento" });
    expect(t.secoes[1].colunas[2].titulo).toBe("Vencimento");
    expect(t.secoes[1].linhas[0].celulas).toEqual(["Obra 1", "Aluguel", "02/03/2026", "Conta p1", "F", 100, -60]);
  });
});
