/** Frente E, itens 11 e 12 — as regras puras das Compras por categoria e do Giro, curva ABC e movimentações do estoque */
import { describe, expect, it } from "vitest";
import { arquivoCompras, comprasPorCategoria, hrefCompras, seriesCompras, tabelaCompras } from "@/lib/financeiro/compras-relatorio";
import {
  arquivoEstoque, giroEAbc, hrefGiro, hrefMovimentacoes, resumoMovimentacoes, tabelaGiro, tabelaMovimentacoes, type MovGiro, type ProdutoGiro,
} from "@/lib/estoque/relatorios-estoque";

/** Cada lançamento vale pelo custo da hora dele: aqui, o mesmo do começo ao fim */
const CUSTO: Record<string, number | null> = { P1: 10, P2: 2, P3: 6, P4: null, P5: 5, P6: 1, P7: 3 };
const produto = (id: string, custoMedio: number | null): ProdutoGiro => ({ id, nome: id, codigo: null, unidade: "un", categoria: null, custoMedio });
const mov = (produtoId: string, dia: string, tipo: MovGiro["tipo"], quantidade: number, saldoApos: number): MovGiro => ({ produtoId, dia, tipo, quantidade, saldoApos, valor: CUSTO[produtoId] == null ? null : Math.abs(quantidade) * CUSTO[produtoId]! });

/*
 * Período 01 a 10/03/2026 (10 dias), hoje 10/03. Conferido à mão:
 *  P1 (custo 10): saldo 100 antes; saída 30 (03), separação 20 (06) com 5 desfeitos (06), devolução 5 (08), entrada 40 (09).
 *     Consumo 30 + 20 − 5 − 5 = 40; saldo de cada dia 100,100,70,70,70,55,55,60,100,100 → médio 78; giro 40/78 = 0,5;
 *     cobertura 100 ÷ (40/10) = 25 dias; consumido 400.
 *  P2 (custo 2): entrada 50 (02), saída 50 (04): consumo 50, médio (50 × 2)/10 = 10, giro 5,0; saldo 0 → sem cobertura.
 *  P3 (custo 6): saldo 30, saída 10 (05): médio (30×4 + 20×6)/10 = 24; giro 0,4; consumido 60.
 *  P4 (sem custo): saldo 5, saída 3 (02): consumo 3, consumido 0 (sem custo) → classe C.
 *  P5 (custo 5): parado com 8 → Sem saída, 40 parado. P7 (custo 3): só um ajuste de −2 → Sem saída, 24 parado.
 *  P6: sem saldo e sem movimento → fora.
 *  Curva: 400 + 100 + 60 + 0 = 560; P1 71,4% (A), P2 antes 71,4% (A, acumula 89,3%), P3 antes 89,3% (B), P4 (C).
 */
const produtos = [produto("P1", 10), produto("P2", 2), produto("P3", 6), produto("P4", null), produto("P5", 5), produto("P6", 1), produto("P7", 3)];
const razao: MovGiro[] = [
  mov("P5", "2026-01-10", "ENTRADA", 8, 8),
  mov("P3", "2026-02-01", "ENTRADA", 30, 30), mov("P4", "2026-02-01", "ENTRADA", 5, 5), mov("P7", "2026-02-01", "ENTRADA", 10, 10),
  mov("P1", "2026-02-20", "ENTRADA", 100, 100),
  mov("P2", "2026-03-02", "ENTRADA", 50, 50), mov("P4", "2026-03-02", "SAIDA", -3, 2),
  mov("P1", "2026-03-03", "SAIDA", -30, 70), mov("P2", "2026-03-04", "SAIDA", -50, 0),
  mov("P3", "2026-03-05", "SAIDA", -10, 20), mov("P7", "2026-03-05", "AJUSTE", -2, 8),
  mov("P1", "2026-03-06", "RESERVA", -20, 50), mov("P1", "2026-03-06", "RESERVA", 5, 55),
  mov("P1", "2026-03-08", "DEVOLUCAO", 5, 60), mov("P1", "2026-03-09", "ENTRADA", 40, 100),
];

describe("Giro e curva ABC", () => {
  const r = giroEAbc(produtos, razao, { de: "2026-03-01", ate: "2026-03-10" }, "2026-03-10");

  it("o consumo, o estoque médio, o giro e a cobertura de cada produto", () => {
    const p1 = r.linhas.find((l) => l.produtoId === "P1")!;
    expect([p1.saldoInicial, p1.entradas, p1.consumo, p1.saldoFinal, p1.estoqueMedio, p1.giro, p1.cobertura, p1.valorConsumo, p1.valorEstoque])
      .toEqual([100, 40, 40, 100, 78, 0.5, 25, 400, 1000]);
    const p2 = r.linhas.find((l) => l.produtoId === "P2")!;
    expect([p2.consumo, p2.estoqueMedio, p2.giro, p2.cobertura]).toEqual([50, 10, 5, null]);
    const p3 = r.linhas.find((l) => l.produtoId === "P3")!;
    expect([p3.estoqueMedio, p3.giro, p3.cobertura, p3.valorConsumo, p3.valorEstoque]).toEqual([24, 0.4, 20, 60, 120]);
    const p4 = r.linhas.find((l) => l.produtoId === "P4")!;
    expect([p4.consumo, p4.estoqueMedio, p4.giro, p4.cobertura, p4.valorConsumo]).toEqual([3, 2.3, 1.3, 6, 0]);
    expect(r.linhas.find((l) => l.produtoId === "P7")!.ajustes).toBe(-2);
    expect(r.dias).toBe(10);
  });

  it("a curva: A até 80% do acumulado, B até 95%, C o resto; o parado no fim, o de mais dinheiro primeiro", () => {
    expect(r.linhas.map((l) => [l.produtoId, l.classe, l.percentual, l.acumulado])).toEqual([
      ["P1", "A", 71.4, 71.4], ["P2", "A", 17.9, 89.3], ["P3", "B", 10.7, 100], ["P4", "C", 0, 100], ["P5", "sem", 0, 0], ["P7", "sem", 0, 0],
    ]);
    expect(r.classes).toEqual({
      A: { produtos: 2, valorConsumo: 500, valorEstoque: 1000 }, B: { produtos: 1, valorConsumo: 60, valorEstoque: 120 },
      C: { produtos: 1, valorConsumo: 0, valorEstoque: 0 }, sem: { produtos: 2, valorConsumo: 0, valorEstoque: 64 },
    });
    // Em valor: 560 ÷ (780 + 20 + 144 + 40 + 26,4) = 0,55
    expect(r.total).toEqual({ produtos: 6, valorConsumo: 560, valorEstoque: 1184, giro: 0.6 });
  });

  it("o que voltou ao fornecedor sai das entradas e não é consumo; saldo inicial + entradas − consumo + ajustes = saldo final", () => {
    const g = giroEAbc([produto("P1", 10)], [
      mov("P1", "2026-02-01", "ENTRADA", 3, 3), mov("P1", "2026-03-02", "ENTRADA", 10, 13), { ...mov("P1", "2026-03-02", "SAIDA", -10, 3), origem: "COMPRA" },
      mov("P1", "2026-03-02", "ENTRADA", 10, 13), { ...mov("P1", "2026-03-04", "SAIDA", -2, 11), origem: "OS" }, mov("P1", "2026-03-05", "AJUSTE", -1, 10),
    ], { de: "2026-03-01", ate: "2026-03-10" }, "2026-03-10").linhas[0];
    expect([g.saldoInicial, g.entradas, g.consumo, g.ajustes, g.saldoFinal]).toEqual([3, 10, 2, -1, 10]);
    const t = tabelaGiro(giroEAbc(produtos, razao, { de: "2026-03-01", ate: "2026-03-10" }, "2026-03-10"), { rotuloPeriodo: "x", classe: null, visao: "giro", arquivo: "x" }).secoes[0];
    const k = (n: string) => t.colunas.findIndex((c) => c.titulo === n);
    expect(t.linhas.find((l) => l.celulas[0] === "P7")!.celulas[k("Ajustes")]).toBe(-2);
  });

  it("o separado para OS ainda é da empresa: entra no valor em estoque, sem mexer no saldo, no consumo nem no giro", () => {
    const p = { id: "s", nome: "Suporte", codigo: 9, unidade: "un", categoria: null, custoMedio: 41.2647 };
    const razao = [
      { produtoId: "s", dia: "2026-01-02", tipo: "ENTRADA" as const, origem: "COMPRA" as const, quantidade: 15, saldoApos: 15 },
      { produtoId: "s", dia: "2026-01-03", tipo: "RESERVA" as const, origem: "OS" as const, quantidade: -4, saldoApos: 11 },
    ];
    const d = { de: "2026-01-01", ate: "2026-12-31" };
    const sem = giroEAbc([p], razao, d, "2026-01-10").linhas[0], com = giroEAbc([{ ...p, reservado: 4 }], razao, d, "2026-01-10").linhas[0];
    expect([sem.valorEstoque, com.valorEstoque]).toEqual([453.91, 618.97]); // 618,97 = o Custo total da Situação de estoque
    expect({ ...com, valorEstoque: 0 }).toEqual({ ...sem, valorEstoque: 0 });
    // Tudo separado e sem movimento no período: o produto continua no relatório
    expect(giroEAbc([{ ...p, reservado: 4 }], [], d, "2026-01-10").linhas.map((l) => l.valorEstoque)).toEqual([165.06]);
  });

  it("o futuro não conta: o período que passa de hoje dá o mesmo; o movimento depois do fim fica fora", () => {
    const mes = giroEAbc(produtos, razao, { de: "2026-03-01", ate: "2026-03-31" }, "2026-03-10");
    expect(mes.linhas.map((l) => [l.produtoId, l.estoqueMedio, l.giro, l.cobertura])).toEqual(r.linhas.map((l) => [l.produtoId, l.estoqueMedio, l.giro, l.cobertura]));
    const ate5 = giroEAbc(produtos, razao, { de: "2026-03-01", ate: "2026-03-05" }, "2026-03-10");
    expect(ate5.linhas.find((l) => l.produtoId === "P1")!.consumo).toBe(30);
  });

  it("o Exportar com o filtro da classe e o resumo da curva", () => {
    const t = tabelaGiro(r, { rotuloPeriodo: "março de 2026", classe: "A", visao: "abc", arquivo: "x" });
    expect(t.titulo).toBe("Curva ABC");
    const g = tabelaGiro(r, { rotuloPeriodo: "março de 2026", classe: null, visao: "giro", arquivo: "x" });
    expect([g.titulo, g.secoes.length]).toEqual(["Giro de estoque", 1]);
    // O total embaixo da coluna certa
    const col = (n: string) => g.secoes[0].colunas.findIndex((c) => c.titulo === n), total = g.secoes[0].linhas.at(-1)!.celulas;
    expect([total[col("Giro")], total[col("Valor consumido")], total[col("Valor em estoque")]]).toEqual([0.6, 560, 1184]);
    expect(t.filtros).toEqual(["Período: março de 2026", "Classe A"]);
    expect(t.secoes[0].linhas.map((l) => l.celulas[0])).toEqual(["P1", "P2", "Total (2 produtos)"]);
    expect(t.secoes[1].linhas.map((l) => l.celulas)).toEqual([["Classe A", 2, 500, 1000], ["Classe B", 1, 60, 120], ["Classe C", 1, 0, 0], ["Sem saída", 2, 0, 64]]);
    expect(hrefGiro({ classe: "B", mes: "2026-03" }, "pdf")).toBe("/api/estoque/relatorios/giro-abc?formato=pdf&classe=B&mes=2026-03");
    expect(arquivoEstoque("giro-e-curva-abc", { de: "2026-01-01", ate: "2026-12-31" })).toBe("giro-e-curva-abc-2026");
  });
});

describe("Movimentações", () => {
  it("o resumo por tipo conta os movimentos e soma o valor dos que têm custo; o custo some para quem não vê", () => {
    const res = resumoMovimentacoes([
      { tipo: "ENTRADA", quantidade: 40, valor: 400 }, { tipo: "ENTRADA", quantidade: 2.5, valor: 8.33 },
      { tipo: "SAIDA", quantidade: -30, valor: 300 }, { tipo: "SAIDA", quantidade: 10, valor: 100 }, { tipo: "RESERVA", quantidade: 5, valor: null }, { tipo: "AJUSTE", quantidade: -1, valor: 10 },
    ]);
    expect(res.map((x) => [x.rotulo, x.movimentos, x.valor])).toEqual([["Entrada", 2, 408.33], ["Saída", 2, 200], ["Transferência", 0, 0], ["Separação", 1, 0], ["Devolução", 0, 0], ["Ajuste", 1, -10]]);
    const linha = { id: "m", data: "2026-03-03T13:05:00.000Z", produtoId: "p", produto: "12 · Gás", unidade: "kg", tipo: "SAIDA" as const, origem: "OS" as const, locais: null, quantidade: -2, saldoApos: 8, custoUnitario: null, valor: null, observacao: "OS 7", usuario: "Ana" };
    const com = tabelaMovimentacoes([linha], res, { rotuloPeriodo: "março de 2026", tipo: "SAIDA", origem: "OS", comCusto: true, arquivo: "x" });
    expect(com.filtros).toEqual(["Período: março de 2026", "Tipo: Saída", "Origem: Ordem de serviço"]);
    expect(com.secoes[0].linhas[0].celulas).toEqual(["12 · Gás", "03/03/2026, 10:05", "Saída", "Ordem de serviço", -2, "kg", 8, null, null, "Ana", "OS 7"]);
    const sem = tabelaMovimentacoes([linha], res, { rotuloPeriodo: "x", tipo: null, origem: null, comCusto: false, arquivo: "x" });
    expect(sem.secoes[0].colunas.map((c) => c.titulo)).not.toContain("Custo unitário");
    expect(sem.secoes[1].colunas.map((c) => c.titulo)).toEqual(["Tipo", "Movimentos"]);
    expect(hrefMovimentacoes({ tipo: "SAIDA", pagina: "2" })).toBe("/estoque/relatorios/movimentacoes?tipo=SAIDA&pagina=2");
    expect(hrefMovimentacoes({ tipo: "SAIDA", pagina: "2" }, "csv")).toBe("/api/estoque/relatorios/movimentacoes?formato=csv&tipo=SAIDA");
  });
});

describe("Compras por categoria", () => {
  it("cada categoria mês a mês, a maior primeiro; Sem categoria; o que está fora dos meses não conta", () => {
    const meses = ["2026-01", "2026-02", "2026-03"];
    const c = comprasPorCategoria([
      { notaId: "1", dia: "2026-01-15", valor: 5000, categoriaId: "m", categoria: "Materiais", fornecedorId: "f1" },
      { notaId: "2", dia: "2026-01-31", valor: 300, categoriaId: "m", categoria: "Materiais", fornecedorId: "f1" },
      { notaId: "3", dia: "2026-01-20", valor: 1200.5, categoriaId: "f", categoria: "Ferramentas", fornecedorId: "f2" },
      { notaId: "4", dia: "2026-03-05", valor: 800, categoriaId: null, categoria: null, fornecedorId: "f1" },
      { notaId: "5", dia: "2025-12-30", valor: 999, categoriaId: "m", categoria: "Materiais", fornecedorId: "f3" },
    ], meses);
    expect(c.linhas.map((l) => [l.nome, l.valores, l.total, l.notas, l.percentual])).toEqual([
      ["Materiais", [5300, 0, 0], 5300, 2, 72.6], ["Ferramentas", [1200.5, 0, 0], 1200.5, 1, 16.4], ["Sem categoria", [0, 0, 800], 800, 1, 11],
    ]);
    expect(c.meses.map((m) => [m.rotulo, m.total, m.notas])).toEqual([["jan/2026", 6500.5, 3], ["fev/2026", 0, 0], ["mar/2026", 800, 1]]);
    expect(c.total).toEqual({ valor: 7300.5, notas: 4, fornecedores: 2, mediaMes: 3650.25 });
    expect(seriesCompras(c).map((s) => s.nome)).toEqual(["Materiais", "Ferramentas", "Sem categoria"]);
    const t = tabelaCompras(c, { rotuloPeriodo: "2026", arquivo: "x" });
    expect(t.secoes[0].colunas.map((x) => x.titulo)).toEqual(["Categoria", "jan/2026", "fev/2026", "mar/2026", "Total", "Compras", "%"]);
    expect(t.secoes[0].linhas.at(-1)!.celulas).toEqual(["Total", 6500.5, 0, 800, 7300.5, 4, 100]);
    expect(hrefCompras({ periodo: "ano" }, "xlsx")).toBe("/api/financeiro/relatorios/compras-categorias?formato=xlsx&periodo=ano");
    expect(arquivoCompras({ de: "2026-01-01", ate: "2026-12-31" })).toBe("compras-por-categoria-2026");
    expect(arquivoCompras(null, "2026-03")).toBe("compras-por-categoria-2026-03");
  });
});

describe("Compras por produto e relações (regras puras, compras-detalhe.ts)", () => {
  it("o valor da nota repartido pelos itens em centavos exatos; a unidade do estoque; a nota sem itens à parte", async () => {
    const { comprasPorProduto, itensDaNota, repartirCompra, relacaoItens, hrefComprasVisao, arquivoComprasVisao, visaoComprasDaUrl } = await import("@/lib/financeiro/compras-detalhe");
    expect(repartirCompra(1000, [1, 1, 1])).toEqual([334, 333, 333]);
    expect(repartirCompra(500, [0, 0])).toEqual([250, 250]);
    const nota = (notaId: string, valor: number, itens: [string | null, string, number, number, number][]) => ({
      notaId, dia: "2026-01-10", numero: notaId, fornecedorId: "f", fornecedor: "F", categoria: null, valor,
      itens: itens.map(([produtoId, descricao, quantidade, valorTotal, fator], k) => ({ numeroItem: k + 1, produtoId, produto: produtoId ? `Prod ${produtoId}` : null, unidadeProduto: produtoId ? "un" : null, descricao, unidade: "CX", quantidade, fator, valorTotal })),
    });
    const a = nota("a", 100, [["p1", "X", 2, 60, 12], [null, "Frete avulso", 1, 30, 1]]);
    expect(itensDaNota(a).map((i) => [i.nome, i.quantidade, i.unidade, i.valor])).toEqual([["Prod p1", 24, "un", 66.67], ["Frete avulso", 1, "CX", 33.33]]);
    const r = comprasPorProduto([a, nota("b", 10, [])]);
    expect([r.total.valor, r.semItens, r.comprado]).toEqual([100, { notas: 1, valor: 10 }, 110]);
    expect(relacaoItens([a, nota("b", 10, [])])).toMatchObject({ total: { itens: 2, valor: 100, notas: 1 }, comprado: 110 });
    expect(visaoComprasDaUrl("itens")).toBe("itens");
    expect(visaoComprasDaUrl("x")).toBe("categorias");
    expect(hrefComprasVisao({ visao: "notas", mes: "2026-03", pagina: "2" })).toBe("/financeiro/relatorios/compras-categorias?visao=notas&mes=2026-03&pagina=2");
    expect(hrefComprasVisao({ visao: "categorias", mes: "2026-03" }, "csv")).toBe("/api/financeiro/relatorios/compras-categorias?formato=csv&mes=2026-03");
    expect(arquivoComprasVisao("itens", { de: "2026-01-01", ate: "2026-12-31" })).toBe("produtos-comprados-2026");
  });
});
