import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { hrefAnalise, hrefCategoriaNoExtrato, lerLado, montarAnalise } from "@/lib/financeiro/analise-categorias";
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
  it("sem nada, tudo zero", () => {
    expect(montarAnalise([], CATS)).toEqual({ receitas: [], despesas: [], totalReceitas: 0, totalDespesas: 0, resultado: 0 });
  });
});

describe("F7: links", () => {
  it("o endereço da análise", () => {
    expect(hrefAnalise({ mes: "2026-12", contas: "inter" })).toBe("/financeiro/fluxo-caixa/categorias?mes=2026-12&contas=inter");
    expect(hrefAnalise({ de: "2026-12-01", ate: "2026-12-15", lado: "previsto" })).toBe("/financeiro/fluxo-caixa/categorias?de=2026-12-01&ate=2026-12-15&lado=previsto");
    expect(lerLado("previsto")).toBe("previsto");
    expect(lerLado(undefined)).toBe("realizado");
  });
  it("a categoria abre o extrato do mesmo período e contas; no realizado, só o realizado; sem categoria não abre", () => {
    const q = { de: "2026-12-01", ate: "2026-12-31", contas: "inter", lado: "realizado" as const };
    expect(hrefCategoriaNoExtrato({ categoriaId: "srv" }, "ENTRADA", q))
      .toBe("/financeiro/extrato?de=2026-12-01&ate=2026-12-31&categoria=srv&contas=inter&card=RECEITAS_REALIZADAS");
    expect(hrefCategoriaNoExtrato({ categoriaId: "alu" }, "SAIDA", { ...q, contas: null, lado: "previsto" }))
      .toBe("/financeiro/extrato?de=2026-12-01&ate=2026-12-31&categoria=alu");
    expect(hrefCategoriaNoExtrato({ categoriaId: null }, "ENTRADA", q)).toBeNull();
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
