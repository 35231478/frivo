/**
 * Frente E, itens 5 e 13 — as regras puras: as séries do gráfico (seis com cor e "Outros", a cor segue a série), a
 * análise por centros (rateio já dividido, sem centro, filtro, centavos) e a de categorias mês a mês, e as tabelas do
 * Exportar.
 */
import { describe, expect, it } from "vitest";
import { seriesCategorias, serieOutros } from "@/lib/ui/tokens";
import { ID_OUTROS, eixoDasBarras, eixoDasLinhas, seriesDoGrafico } from "@/lib/relatorios/grafico-mensal";
import { hrefCentros, montarAnaliseCentros, seriesCentros, tabelaCentros, arquivoCentros } from "@/lib/financeiro/centros-analise";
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
  const meses = ["2026-03", "2026-04"];

  it("os centros pelo nome, Sem centro no fim; centro desconhecido vai para Sem centro; sem erro de centavos", () => {
    const a = montarAnaliseCentros({ movimentos, centros, meses });
    expect(a.linhas.map((l) => [l.nome, l.receitas, l.despesas, l.saldo, l.margem, l.saldoMes])).toEqual([
      ["Obra Alfa", 1000.3, 0, 1000.3, 100, [1000.3, 0]],
      ["Obra Beta", 0, 300, -300, null, [0, -300]],
      ["Sem centro de custo", 0, 50, -50, null, [0, -50]],
    ]);
    expect(a.total).toEqual({ receitas: 1000.3, despesas: 350, saldo: 650.3, margem: 65 });
    expect(a.meses.map((m) => m.saldo)).toEqual([1000.3, -350]);
  });

  it("o filtro de centro mostra só ele (o total é o dele); as opções são os centros com valor", () => {
    const a = montarAnaliseCentros({ movimentos, centros, meses, centro: "b" });
    expect(a.linhas.map((l) => l.nome)).toEqual(["Obra Beta"]);
    expect(a.total.saldo).toBe(-300);
    expect(a.opcoes.map((o) => o.nome)).toEqual(["Obra Alfa", "Obra Beta", "Sem centro de custo"]);
    expect(seriesCentros(a).map((x) => x.nome)).toEqual(["Obra Beta"]);
    // A cor do centro escolhido é a mesma de quando aparecem todos
    const todos = montarAnaliseCentros({ movimentos, centros, meses });
    expect(seriesCentros(a)[0].cor).toBe(seriesCentros(todos).find((x) => x.id === "b")!.cor);
  });

  it("o Exportar: o resumo (com o inativo marcado; despesas com menos, como na tela) e o saldo mensal; o endereço e o arquivo", () => {
    const a = montarAnaliseCentros({ movimentos, centros, meses });
    const t = tabelaCentros(a, { rotuloPeriodo: "Março a abril", arquivo: "x" });
    expect(t.secoes[0].linhas.map((l) => l.celulas)).toEqual([
      ["Obra Alfa", 1000.3, 0, 1000.3, 100], ["Obra Beta (inativo)", 0, -300, -300, null], ["Sem centro de custo", 0, -50, -50, null], ["Total", 1000.3, -350, 650.3, 65],
    ]);
    expect(t.secoes[1].colunas.map((c) => c.titulo)).toEqual(["Centro de custo", "mar/2026", "abr/2026", "Total"]);
    expect(t.secoes[1].linhas.at(-1)!.celulas).toEqual(["Total", 1000.3, -350, 650.3]);
    expect(hrefCentros({ centro: "a", periodo: "ano" }, "pdf")).toBe("/api/financeiro/relatorios/analise-centros?formato=pdf&centro=a&periodo=ano");
    expect(hrefCentros({ mes: "2026-03" })).toBe("/financeiro/relatorios/analise-centros?mes=2026-03");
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

  it("o Exportar e o endereço", () => {
    const c = montarCategoriasMensal({ lancamentos, categorias, meses: ["2026-03", "2026-04"], tipo: "receitas" });
    const t = tabelaCategoriasMes(c, { rotuloPeriodo: "2026", lado: "previsto", contas: "Banco Exemplo", arquivo: "x" });
    expect(t.titulo).toBe("Receitas por categoria");
    expect(t.filtros).toEqual(["Período: 2026", "Previsto", "Contas: Banco Exemplo"]);
    expect(t.secoes[0].linhas.at(-1)!.celulas).toEqual(["Total", 100.1, 350.2, 450.3, 100]);
    expect(hrefCategoriasMes({ tipo: "despesas", lado: "previsto", periodo: "ano" }, "csv")).toBe("/api/financeiro/relatorios/categorias-mensal?formato=csv&tipo=despesas&lado=previsto&periodo=ano");
    expect(hrefCategoriasMes({ tipo: "receitas", lado: "realizado" })).toBe("/financeiro/relatorios/categorias-mensal");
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
    expect(l.centros.map((c) => c.id)).toEqual(["c1", "c2", "sem"]);
    const so = montarLancamentosCentros({ movimentos: [{ tipo: "ENTRADA", dia: "2026-03-01", valor: 5, categoriaId: null, centroCustoId: null }], categorias: [], centros: [], centro: "sem", categoria: "__sem__", tipo: "despesas" });
    expect([so.filtros.centro?.nome, so.filtros.categoria?.nome, so.total.lancamentos]).toEqual(["Sem centro de custo", "Sem categoria", 0]);
    expect(hrefLancamentosCentros({ centro: "c1", mes: "2026-03", pagina: "2" })).toBe("/financeiro/relatorios/analise-centros?visao=lancamentos&centro=c1&mes=2026-03&pagina=2");
    expect(hrefLancamentosCentros({ tipo: "receitas" }, "csv")).toBe("/api/financeiro/relatorios/analise-centros?formato=csv&visao=lancamentos&tipo=receitas");
    expect(arquivoLancamentosCentros({ de: "2026-01-01", ate: "2026-12-31" }, null)).toBe("lancamentos-por-centro-de-custo-2026");
    const t = tabelaLancamentosCentros(l, { rotuloPeriodo: "mar/2026", arquivo: "x" });
    expect(t.secoes[1].linhas[0].celulas).toEqual(["Obra 1", "Aluguel", "02/03/2026", "Conta p1", "F", 100, -60]);
  });
});
