/**
 * As pílulas dos relatórios de contas (Conta Azul, linha 161): origem, categoria, centro, conta e pessoa. A conta com
 * rateio entra com a parte marcada; a parte que não fecha centavos não some nem dobra.
 */
import { describe, expect, it } from "vitest";
import { filtrarPelasPilulas, pilulasDoCadastro, type Classificado, type NomesDasPilulas } from "@/lib/financeiro/pilulas-parcelas";
import { juntarFolhaDasBaixas } from "@/lib/financeiro/sigilo-folha";

type R = Classificado & { id: string; valor: number };
const NOMES: NomesDasPilulas = {
  categorias: new Map([["k1", "Serviços"], ["k2", "Materiais"]]), centros: new Map([["o1", "Obra Norte"], ["o2", "Obra Sul"]]), contas: new Map([["b1", "Banco"]]),
};
const rateio = [
  { categoriaId: "k1", valor: 33.33, percentual: 33.33, centros: [{ centroCustoId: "o1", valor: 33.33, percentual: 100 }] },
  { categoriaId: "k2", valor: 66.67, percentual: 66.67, centros: [{ centroCustoId: "o2", valor: 66.67, percentual: 100 }] },
];
const L: R[] = [
  { id: "a", valor: 50, origem: "CONTRATO", categorias: ["k1"], centros: [], conta: "b1", pessoa: "p1", nomePessoa: "Ana" },
  { id: "b", valor: 100, categorias: ["k1", "k2"], centros: ["o1", "o2"], rateio, conta: null, pessoa: "p2", nomePessoa: "Beto" },
  { id: "c", valor: 10, categorias: [], centros: [], conta: "b1", pessoa: null },
];
const filtrar = (m: Record<string, string[]>, o?: Parameters<typeof filtrarPelasPilulas>[4]) =>
  filtrarPelasPilulas(L, m, NOMES, (r, parte) => { const valor = parte(r.valor); return valor ? { ...r, valor } : null; }, o);

describe("as pílulas das contas", () => {
  it("cada pílula com os valores do período, o sem valor no fim", () => {
    const f = filtrar({}).filtros;
    expect(f.map((x) => [x.id, x.opcoes.map((o) => o.rotulo)])).toEqual([
      ["origem", expect.any(Array)], ["categoria", ["Materiais", "Serviços", "Sem categoria"]], ["centro", ["Obra Norte", "Obra Sul", "Sem centro de custo"]],
      ["conta", ["Banco", "Sem conta informada"]], ["pessoa", ["Ana", "Beto", "Sem nome"]],
    ]);
    expect(filtrar({}, { quais: ["pessoa"], titulos: { pessoa: "Fornecedor" } }).filtros.map((x) => [x.id, x.titulo])).toEqual([["pessoa", "Fornecedor"]]);
  });

  it("o rateio entra com a parte marcada, e as duas partes fecham o valor", () => {
    expect(filtrar({ centro: ["o1"] }).registros.map((r) => [r.id, r.valor])).toEqual([["b", 33.33]]);
    expect(filtrar({ categoria: ["k1"] }).registros.map((r) => [r.id, r.valor])).toEqual([["a", 50], ["b", 33.33]]);
    expect(filtrar({ centro: ["o2"] }).registros[0].valor + 33.33).toBeCloseTo(100, 8);
    expect(filtrar({ categoria: ["k1"], centro: ["o2"] }).registros).toEqual([]);
    expect(filtrar({ categoria: ["sem"] }).registros.map((r) => r.id)).toEqual(["c"]);
    expect(filtrar({ pessoa: ["p1"], conta: ["b1"] }).registros.map((r) => r.id)).toEqual(["a"]);
  });

  it("a categoria marcada sem conta no período mostra nada, com o nome dela", () => {
    const nomes = { ...NOMES, categorias: new Map([...NOMES.categorias, ["k9", "Aluguel"]]) };
    const r = filtrarPelasPilulas(L, { categoria: ["k9"] }, nomes, (x) => x);
    expect(r.registros).toEqual([]);
    expect(r.filtros.find((f) => f.id === "categoria")!.opcoes.at(-1)).toEqual({ valor: "k9", rotulo: "Aluguel" });
  });

  it("as pílulas do cadastro, para a tela que ainda não leu a classificação", () => {
    const f = pilulasDoCadastro(NOMES, ["categoria", "centro", "conta"]);
    expect(f.map((x) => x.opcoes.at(-1)!.valor)).toEqual(["sem", "sem", "sem"]);
    expect(f.every((x) => x.marcados === null)).toBe(true);
  });
});

describe("a folha oculta nas baixas", () => {
  const b = (id: string, categorias: string[], centros: string[], principal: number, r?: typeof rateio) => ({
    id, dia: "2026-11-05", contaBancariaId: "b1", contaNome: "Banco", nome: `Pessoa ${id}`, descricao: "Salário", forma: "PIX",
    principal, juros: 0, multa: 0, desconto: 0, tarifa: 0, liquido: principal, href: "/x", categorias, centros, rateio: r,
  });
  it("junta por dia, conta, categoria e centro; o rateio se divide e conta uma baixa só", () => {
    const l = juntarFolhaDasBaixas([b("1", ["k1"], ["o1"], 1000), b("2", ["k1"], ["o1"], 500), b("3", ["k1", "k2"], ["o1", "o2"], 100, rateio)] as any, new Set(["1", "2", "3"]) as any);
    expect(l.map((x: any) => [x.categorias, x.centros, x.principal]).sort()).toEqual([[["k1"], ["o1"], 1533.33], [["k2"], ["o2"], 66.67]]);
    expect(l.reduce((s: number, x: any) => s + (x.agrupadas ?? 1), 0)).toBe(3);
    expect(JSON.stringify(l)).not.toMatch(/Pessoa/);
  });
});
