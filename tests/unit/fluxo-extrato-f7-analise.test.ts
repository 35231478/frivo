import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { hrefAnalise, hrefDaCategoria, montarAnalise, situacaoTotal } from "@/lib/financeiro/analise-categorias";
import { SEM_CATEGORIA } from "@/lib/financeiro/fluxo-mensal";

/** F7 (docs/fluxo-extrato/proposta.md, Parte 4.3): a análise por categorias, regras puras */
const ler = (f: string) => readFileSync(f, "utf8");
const CATS = [
  { id: "srv", nome: "Serviços", cor: "#000", ativo: true },
  { id: "pecas", nome: "Peças", cor: "#000", ativo: true },
  { id: "alu", nome: "Aluguel", cor: "#000", ativo: true },
];

describe("F7: montarAnalise", () => {
  const a = montarAnalise([
    { dia: "2026-12-01", tipo: "ENTRADA", valor: 600, categoriaId: "srv" },
    { dia: "2026-12-02", tipo: "ENTRADA", valor: 150, categoriaId: "srv" },
    { dia: "2026-12-03", tipo: "ENTRADA", valor: 250, categoriaId: "pecas" },
    { dia: "2026-12-04", tipo: "ENTRADA", valor: 250, categoriaId: null },
    { dia: "2026-12-05", tipo: "SAIDA", valor: 400, categoriaId: "alu" },
    { dia: "2026-12-06", tipo: "SAIDA", valor: 33.33, categoria: "Texto antigo" },
  ], CATS);

  it("receitas e despesas por categoria, a maior primeiro; empate pelo nome, Sem categoria no fim", () => {
    expect(a.receitas.map((i) => [i.nome, i.valor, i.quantidade])).toEqual([["Serviços", 750, 2], ["Peças", 250, 1], [SEM_CATEGORIA, 250, 1]]);
    expect(a.despesas.map((i) => [i.nome, i.categoriaId])).toEqual([["Aluguel", "alu"], ["Texto antigo", null]]);
  });
  it("a parte de cada uma no total, com uma casa; o resultado é receitas menos despesas", () => {
    expect(a.receitas.map((i) => i.percentual)).toEqual([60, 20, 20]);
    expect(a.despesas.map((i) => i.percentual)).toEqual([92.3, 7.7]);
    expect([a.totalReceitas, a.totalDespesas, a.resultado]).toEqual([1250, 433.33, 816.67]);
  });
  it("abre por centro de custo, com o em aberto, o vencido e o baixado; as partes fecham na categoria no centavo", () => {
    const x = montarAnalise([
      { dia: "2026-12-01", tipo: "ENTRADA", valor: 33.34, categoriaId: "srv", centroCustoId: "obra", situacao: { aberto: 3334, vencido: 3334, baixado: 0, perda: 0 } },
      { dia: "2026-12-01", tipo: "ENTRADA", valor: 66.66, categoriaId: "srv", centroCustoId: null, situacao: { aberto: 0, vencido: 0, baixado: 6000, perda: 666 } },
      { dia: "2026-12-02", tipo: "ENTRADA", valor: 0, categoriaId: "pecas", centroCustoId: "obra", situacao: { aberto: 1000, vencido: 0, baixado: 0, perda: 0 } },
    ], CATS, [{ id: "obra", nome: "Obra 1" }]);
    expect(x.receitas.map((i) => [i.nome, i.valor, i.quantidade, i.situacao])).toEqual([
      ["Serviços", 100, 2, { aberto: 33.34, vencido: 33.34, baixado: 60, perda: 6.66 }], ["Peças", 0, 0, { aberto: 10, vencido: 0, baixado: 0, perda: 0 }],
    ]);
    expect(x.receitas[0].centros.map((c) => [c.nome, c.valor, c.percentual])).toEqual([["Sem centro de custo", 66.66, 66.7], ["Obra 1", 33.34, 33.3]]);
    expect(situacaoTotal(x.receitas)).toEqual({ aberto: 43.34, vencido: 33.34, baixado: 60, perda: 6.66 });
  });
  it("sem nada, tudo zero", () => {
    expect(montarAnalise([], CATS)).toEqual({ receitas: [], despesas: [], totalReceitas: 0, totalDespesas: 0, resultado: 0 });
  });
});

describe("F7: links", () => {
  it("o endereço da análise", () => {
    expect(hrefAnalise({ mes: "2026-12", contas: "inter" })).toBe("/financeiro/fluxo-caixa/categorias?mes=2026-12&contas=inter");
    expect(hrefAnalise({ de: "2026-12-01", ate: "2026-12-15", base: "vencimento" })).toBe("/financeiro/fluxo-caixa/categorias?de=2026-12-01&ate=2026-12-15&base=vencimento");
    expect(hrefAnalise({ mes: "2026-12", base: "baixa" })).toBe("/financeiro/fluxo-caixa/categorias?mes=2026-12");
  });
  it("a categoria abre o extrato do mesmo período e contas; pela baixa, só o realizado; pelo vencimento, a lista das contas; sem categoria não abre", () => {
    const q = { de: "2026-12-01", ate: "2026-12-31", conta: "inter", base: "baixa" as const };
    expect(hrefDaCategoria({ categoriaId: "srv" }, "ENTRADA", q))
      .toBe("/financeiro/extrato?de=2026-12-01&ate=2026-12-31&categoria=srv&contas=inter&card=RECEITAS_REALIZADAS");
    expect(hrefDaCategoria({ categoriaId: "alu" }, "SAIDA", { ...q, conta: null, base: "vencimento" }))
      .toBe("/financeiro/relatorios/consulta?modelo=livre-lancamentos&de=2026-12-01&ate=2026-12-31&f_lado=pagar&f_categoria=alu");
    expect(hrefDaCategoria({ categoriaId: "alu" }, "SAIDA", { ...q, base: "competencia" })).toBeNull();
    expect(hrefDaCategoria({ categoriaId: null }, "ENTRADA", q)).toBeNull();
  });
});

describe("F7: onde fica", () => {
  it("o diário tem Acessar relatório avançado ▾ › Análise por categorias; a página e o Exportar pedem a permissão do fluxo", () => {
    const d = ler("components/financeiro/fluxo-diario-view.tsx");
    expect(d).toMatch(/rotulo="Acessar relatório avançado"/);
    expect(d).toContain(">Análise por categorias</ItemMenu>");
    expect(ler("app/(dashboard)/financeiro/fluxo-caixa/categorias/page.tsx")).toMatch(/"fluxoCaixa"/);
    expect(ler("app/api/financeiro/fluxo-caixa/exportar/route.ts")).toMatch(/analiseCategoriasDaEmpresa/);
  });
});
