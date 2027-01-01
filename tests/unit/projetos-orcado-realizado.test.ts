/**
 * Projetos / obras (O-3, PR C) — orçado × realizado × comprometido, por capítulo e por grupo, e as margens
 * (lib/projetos/orcado-realizado). Contas feitas à mão nos comentários. Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import { orcadoRealizado, ratear, receitaAteAgora, type CapituloCusto } from "@/lib/projetos/orcado-realizado";
import type { CustoReal } from "@/lib/projetos/custo-real";

// Planilha de custo: Rede (tubo 100 × 12 = 1.200 + gás 12 × 80 = 960 = 2.160); Equipamentos (split 4 × 2.500 = 10.000 +
// tubo 60 × 12 = 720 = 10.720); Mão de obra (3 pessoas × 10 dias × 200 = 6.000); Terceiros 4.000. Orçado: 22.880,00.
const CAPS: CapituloCusto[] = [
  { id: "c1", codigo: "1", nome: "Rede", grupo: "MATERIAL", itens: [{ produtoId: "tubo", quantidade: 100, valorUnitario: 12 }, { produtoId: "gas", quantidade: 12, valorUnitario: 80 }] },
  { id: "c2", codigo: "2", nome: "Equipamentos", grupo: "MATERIAL", itens: [{ produtoId: "split", quantidade: 4, valorUnitario: 2500 }, { produtoId: "tubo", quantidade: 60, valorUnitario: 12 }] },
  { id: "c3", codigo: "3", nome: "Mão de obra", grupo: "MAO_DE_OBRA", itens: [{ produtoId: null, quantidade: 30, valorUnitario: 200, pessoas: 3 }] },
  { id: "c4", codigo: "4", nome: "Terceiros", grupo: "TERCEIROS", itens: [{ produtoId: null, quantidade: 1, valorUnitario: 4000 }] },
];
const REAL = {
  grupos: [], total: 12804.6,
  material: {
    estoque: 337.2, notas: 940, despesas: 42, semCusto: 0,
    itens: [{ produtoId: "tubo", descricao: "Tubo", unidade: "m", quantidade: 19.5, valor: 292.5 }, { produtoId: "fita", descricao: "Fita", unidade: "rl", quantidade: 3, valor: 44.7 }],
    notasItens: [{ produtoId: null, valor: 300 }, { produtoId: "gas", valor: 640 }],
  },
  maoDeObra: { horas: 330, valor: 6600, horasSemCusto: 0, pessoas: null },
  despesas: 85.4, servicos: 0,
  contas: { total: 4800, itens: [] },
} as unknown as CustoReal;

describe("orcadoRealizado", () => {
  it("por capítulo: o material pelo produto, o resto pelo grupo; o comprometido; o projetado; o que estourou", () => {
    // Realizado:
    //  tubo 292,50 nos capítulos que o preveem, pelo previsto (1.200 e 720): Rede 182,81; Equipamentos 109,69
    //  fita 44,70: não está na planilha → "Não previsto"
    //  frete 300 (sem produto) pelo orçado do Material (2.160 e 10.720): Rede 50,31; Equipamentos 249,69
    //  gás 640 → Rede; compra em campo 42 pelo orçado: Rede 7,04; Equipamentos 34,96
    //  Rede = 182,81 + 50,31 + 640 + 7,04 = 880,16; Equipamentos = 109,69 + 249,69 + 34,96 = 394,34
    //  mão de obra 6.600 → Mão de obra; despesas 85,40 → não há capítulo de Despesas indiretas: "Fora da planilha"
    //  contas 4.800 → Terceiros
    // Comprometido: tubo 960 (80 m × 12) → Rede 600, Equipamentos 360; split 10.000 → Equipamentos
    // Projetado: Rede max(2.160; 880,16 + 600) = 2.160; Equipamentos max(10.720; 394,34 + 10.360) = 10.754,34;
    //  Mão de obra 6.600; Terceiros 4.800; Não previsto 44,70; Fora 85,40
    const r = orcadoRealizado(CAPS, REAL, [{ produtoId: "tubo", valor: 960 }, { produtoId: "split", valor: 10000 }], { receita: 30000, receitaAteAgora: 12000 });
    expect(r.capitulos.map((l) => [l.chave, l.orcado, l.realizado, l.comprometido, l.projetado, l.acima])).toEqual([
      ["c1", 2160, 880.16, 600, 2160, false],
      ["c2", 10720, 394.34, 10360, 10754.34, false],
      ["c3", 6000, 6600, 0, 6600, true],
      ["c4", 4000, 4800, 0, 4800, true],
      ["nao-previsto", 0, 44.7, 0, 44.7, false],
      ["fora:INDIRETOS", 0, 85.4, 0, 85.4, false],
    ]);
    expect(r.capitulos.find((l) => l.chave === "fora:INDIRETOS")!.nome).toBe("Fora da planilha · Despesas indiretas");
    expect(r.capitulos[2].consumido).toBe(110);
    // Total: orçado 22.880; realizado 12.804,60 (= o custo real inteiro, nada se perde na distribuição); comprometido 10.960;
    // projetado 2.160 + 10.754,34 + 6.600 + 4.800 + 44,70 + 85,40 = 24.444,44
    expect(r.total).toEqual({ orcado: 22880, realizado: 12804.6, comprometido: 10960, projetado: 24444.44 });
    // Margens: prevista (30.000 − 22.880) ÷ 30.000 = 23,7%; real até agora (12.000 − 12.804,60) ÷ 12.000 = −6,7%;
    // projetada (30.000 − 24.444,44) ÷ 30.000 = 18,5%
    expect([r.margemPrevista, r.margemReal, r.margemProjetada]).toEqual([23.7, -6.7, 18.5]);
    // Nada realizado ainda: a margem real não aparece (seria 100%)
    const SEM = { ...REAL, material: { ...REAL.material, itens: [], notasItens: [], despesas: 0 }, maoDeObra: { ...REAL.maoDeObra, valor: 0 }, despesas: 0, contas: { ...REAL.contas, total: 0 } };
    expect(orcadoRealizado(CAPS, SEM, [], { receita: 30000, receitaAteAgora: 12000 })).toMatchObject({ margemReal: null, margemPrevista: 23.7 });
    expect(r.acima).toEqual([{ chave: "c3", nome: "Mão de obra", orcado: 6000, realizado: 6600, excesso: 600 }, { chave: "c4", nome: "Terceiros", orcado: 4000, realizado: 4800, excesso: 800 }]);
  });

  it("o serviço do parceiro (comprado ou a caminho) cai em Terceiros: o capítulo de material não estoura por ele", () => {
    const SO = { ...REAL, material: { ...REAL.material, itens: [], notasItens: [], despesas: 0 }, servicos: 6000, contas: { total: 0, itens: [] } } as CustoReal;
    const r = orcadoRealizado([], SO, [{ produtoId: null, valor: 500, servico: true }], { receita: null, receitaAteAgora: null });
    const g = (x: string) => r.grupos.find((y) => y.grupo === x)!;
    expect([g("TERCEIROS").realizado, g("TERCEIROS").comprometido, g("MATERIAL").realizado, g("MATERIAL").comprometido]).toEqual([6000, 500, 0, 0]);
  });
  it("por grupo: a soma dos capítulos do grupo (o fora da planilha no grupo de origem)", () => {
    const r = orcadoRealizado(CAPS, REAL, [{ produtoId: "tubo", valor: 960 }, { produtoId: "split", valor: 10000 }], { receita: 30000, receitaAteAgora: 12000 });
    expect(r.grupos.map((g) => [g.grupo, g.orcado, g.realizado, g.comprometido, g.projetado, g.acima])).toEqual([
      // Material: realizado 880,16 + 394,34 + 44,70 = 1.319,20; projetado 2.160 + 10.754,34 + 44,70 = 12.959,04
      ["MATERIAL", 12880, 1319.2, 10960, 12959.04, false],
      ["MAO_DE_OBRA", 6000, 6600, 0, 6600, true],
      ["TERCEIROS", 4000, 4800, 0, 4800, true],
      ["INDIRETOS", 0, 85.4, 0, 85.4, false],
      ["IMPOSTOS", 0, 0, 0, 0, false],
    ]);
  });

  it("sem receita, sem margem; sem receita até agora, sem margem real", () => {
    const r = orcadoRealizado(CAPS, REAL, [], { receita: null, receitaAteAgora: null });
    expect([r.margemPrevista, r.margemReal, r.margemProjetada]).toEqual([null, null, null]);
  });

  it("o material sem produto e sem capítulo de Material vai para Fora da planilha", () => {
    const r = orcadoRealizado([CAPS[2]], { ...REAL, material: { ...REAL.material, itens: [], notasItens: [{ produtoId: null, valor: 300 }] } } as CustoReal, [], { receita: null, receitaAteAgora: null });
    expect(r.capitulos.find((l) => l.chave === "fora:MATERIAL")!.realizado).toBe(342); // frete 300 + compra em campo 42
  });
});

describe("apoio", () => {
  it("ratear: centavos exatos, a sobra na última; pesos zerados = iguais", () => {
    expect(ratear(100, [1, 1, 1])).toEqual([33.33, 33.33, 33.34]);
    expect(ratear(10, [0, 0])).toEqual([5, 5]);
    expect(ratear(292.5, [1200, 720])).toEqual([182.81, 109.69]);
  });
  it("a receita até agora: o medido; sem ele, a receita × o avanço", () => {
    expect(receitaAteAgora(30000, 12000, 50)).toBe(12000);
    expect(receitaAteAgora(30000, null, 37.5)).toBe(11250);
    expect(receitaAteAgora(null, null, 50)).toBeNull();
    expect(receitaAteAgora(30000, null, null)).toBeNull();
  });
});
