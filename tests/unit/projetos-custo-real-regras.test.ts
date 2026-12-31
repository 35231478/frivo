/**
 * Projetos / obras (O-3, PR B) — as regras puras do custo real (lib/projetos/custo-real) e o "Não previsto" da aba
 * Materiais. Contas à mão nos comentários. Dados fictícios.
 */
import { describe, expect, it } from "vitest";
import { custoReal, horasDaAtividade, JORNADA_MAXIMA_DIA, type FontesCustoReal } from "@/lib/projetos/custo-real";
import { tempoDeExecucaoMs } from "@/lib/pausas/regras";
import { necessidadesDaObra } from "@/lib/projetos/materiais";

const FONTES: FontesCustoReal = {
  saidas: [
    { produtoId: "tubo", descricao: "Tubo (fictício)", unidade: "m", quantidade: 18, custoUnitario: 15 },
    { produtoId: "tubo", descricao: "Tubo (fictício)", unidade: "m", quantidade: 1.5, custoUnitario: 15 },
    { produtoId: "cabo", descricao: "Cabo (fictício)", unidade: "m", quantidade: 10, custoUnitario: null },
  ],
  notas: [
    { id: "n1", produtoId: "tubo", descricao: "TUBO COBRE", valor: 360, passouPeloEstoque: true, nota: "1/1" },
    { id: "n2", produtoId: null, descricao: "FRETE", valor: 300, passouPeloEstoque: false, nota: "3/1" },
    { id: "n3", produtoId: "gas", descricao: "GAS R410A", valor: 640, passouPeloEstoque: false, nota: "3/1" },
  ],
  horas: [
    { tecnicoId: "rita", nome: "Rita (fictícia)", horas: 8, custoHora: 20, congelado: true },
    { tecnicoId: "bruno", nome: "Bruno (fictício)", horas: 8, custoHora: null, congelado: true },
    { tecnicoId: "rita", nome: "Rita (fictícia)", horas: 20, custoHora: 20, congelado: true },
  ],
  despesas: [{ valor: 85.4, categoria: "COMBUSTIVEL" }, { valor: 42, categoria: "MATERIAL" }],
  contas: [{ id: "cp1", numero: "CP-2027-0001", descricao: "Içamento (fictício)", valor: 4800 }],
};

describe("custoReal", () => {
  it("a mesma pessoa com custos congelados diferentes: cada custo multiplica as horas dele; as horas sem congelar à parte", () => {
    // Rita: 4 h congeladas a R$ 20,00 + 2 h pelo custo de hoje, R$ 40,00 = 80 + 80 = R$ 160,00; média 160 ÷ 6 = R$ 26,67
    const c = custoReal({ ...FONTES, horas: [
      { tecnicoId: "rita", nome: "Rita (fictícia)", horas: 4, custoHora: 20, congelado: true },
      { tecnicoId: "rita", nome: "Rita (fictícia)", horas: 2, custoHora: 40, congelado: false },
    ] }, true);
    expect(c.maoDeObra).toMatchObject({ horas: 6, valor: 160, horasSemCusto: 0, horasCustoDeHoje: 2 });
    expect(c.maoDeObra.pessoas).toEqual([{ tecnicoId: "rita", nome: "Rita (fictícia)", horas: 6, custoHora: 26.67, valor: 160 }]);
  });

  it("cada real entra uma vez, de uma fonte só; a nota que passou pelo estoque não conta (conta o consumo)", () => {
    // Material: estoque (18 + 1,5) × 15 = 292,50 (o cabo sem custo de compra conta 0); notas fora do estoque 300 + 640 = 940
    //   (a de 360 entrou no estoque: não); compra em campo 42 → 292,50 + 940 + 42 = 1.274,50
    // Mão de obra: Rita (8 + 20) × 20 = 560; Bruno 8 h sem custo → 560 (36 h no total, 8 sem custo)
    // Despesas indiretas: 85,40 (a de Material foi para o material). Terceiros: 4.800. Total 6.719,90
    const c = custoReal(FONTES, true);
    expect(c.grupos.map((g) => [g.grupo, g.rotulo, g.valor])).toEqual([
      ["MATERIAL", "Material", 1274.5], ["MAO_DE_OBRA", "Mão de obra", 560], ["TERCEIROS", "Terceiros e outros", 4800], ["INDIRETOS", "Despesas indiretas", 85.4], ["IMPOSTOS", "Impostos", 0],
    ]);
    expect(c.total).toBe(6719.9);
    expect(c.material).toMatchObject({ estoque: 292.5, notas: 940, despesas: 42, semCusto: 1 });
    expect(c.material.notasItens).toEqual([{ produtoId: null, valor: 300 }, { produtoId: "gas", valor: 640 }]);
    expect(c.material.itens.map((i) => [i.produtoId, i.quantidade, i.valor])).toEqual([["tubo", 19.5, 292.5], ["cabo", 10, 0]]);
    expect(c.maoDeObra).toMatchObject({ horas: 36, valor: 560, horasSemCusto: 8 });
    expect(c.maoDeObra.pessoas!.map((p) => [p.nome, p.horas, p.custoHora, p.valor])).toEqual([["Rita (fictícia)", 28, 20, 560], ["Bruno (fictício)", 8, null, 0]]);
    expect(c.contas.total).toBe(4800);
  });

  it("sem Custo de pessoal: só o total do grupo, nenhuma pessoa", () => {
    const c = custoReal(FONTES, false);
    expect(c.maoDeObra.pessoas).toBeNull();
    expect(c.maoDeObra.valor).toBe(560);
  });

  it("a saída estornada por inteiro some; a obra sem nada tem tudo zero", () => {
    const c = custoReal({ ...FONTES, saidas: [{ produtoId: "tubo", descricao: "Tubo", unidade: "m", quantidade: 0, custoUnitario: 15 }], notas: [], horas: [], despesas: [], contas: [] }, true);
    expect([c.total, c.material.itens.length]).toEqual([0, 0]);
  });
});

describe("horasDaAtividade", () => {
  const t = (s: string) => new Date(s);
  const exec = (i: Date, f: Date, p: readonly { inicio: Date; fim: Date | null }[]) => tempoDeExecucaoMs(i, f, p);
  it("do início à conclusão, sem as pausas", () => {
    // 08:00 às 17:00 de Brasília (11:00 a 20:00 UTC) com almoço de 1 h → 8 h
    expect(horasDaAtividade(t("2027-01-04T11:00:00Z"), t("2027-01-04T20:00:00Z"), [{ inicio: t("2027-01-04T15:00:00Z"), fim: t("2027-01-04T16:00:00Z"), motivo: "Almoço" }], exec)).toBe(8);
  });
  it("a que atravessa dias conta no máximo a jornada de cada dia", () => {
    // 08:00 de um dia às 18:00 do outro (Brasília) = 34 h; dois dias × 10 h = 20 h
    expect(JORNADA_MAXIMA_DIA).toBe(10);
    expect(horasDaAtividade(t("2027-01-04T11:00:00Z"), t("2027-01-05T21:00:00Z"), [], exec)).toBe(20);
    // 22:00 às 23:30 de Brasília (01:00 e 02:30 UTC do dia seguinte): um dia só → 1,5 h
    expect(horasDaAtividade(t("2027-01-05T01:00:00Z"), t("2027-01-05T02:30:00Z"), [], exec)).toBe(1.5);
  });
  it("sem início, sem fim ou ao contrário: zero", () => {
    expect(horasDaAtividade(null, t("2027-01-04T20:00:00Z"), [], exec)).toBe(0);
    expect(horasDaAtividade(t("2027-01-04T20:00:00Z"), null, [], exec)).toBe(0);
    expect(horasDaAtividade(t("2027-01-04T20:00:00Z"), t("2027-01-04T11:00:00Z"), [], exec)).toBe(0);
  });
});

describe("o Não previsto da aba Materiais", () => {
  it("o usado na obra fora da planilha entra por último, destacado, com o usado por etapa (e o material digitado em campo)", () => {
    const linhas = necessidadesDaObra(
      [{ produtoId: "tubo", etapaId: "E1", quantidade: 10 }],
      [{ id: "E1", nome: "Rede", ordem: 1, dataInicio: "2027-01-04" }],
      [
        { id: "tubo", nome: "Tubo", unidade: "m", codigo: 1, controlaEstoque: true, saldo: 5 },
        { id: "fita", nome: "Fita aluminizada", unidade: "rl", codigo: 2, controlaEstoque: true, saldo: 7 },
      ],
      [
        { produtoId: "tubo", usado: { E1: 4 } },
        { produtoId: "fita", usado: { E1: 2, "": 1 } },
        { produtoId: "texto:abraçadeira", usado: { E1: 6 } },
        { produtoId: "zerado", usado: { E1: 0 } },
      ],
      { fimHorizonte: null, livres: [{ id: "texto:abraçadeira", nome: "Abraçadeira", unidade: "un", codigo: null, controlaEstoque: false, saldo: null }] },
    );
    expect(linhas.map((l) => [l.produtoId, l.naoPrevisto, l.previsto, l.usado, l.saldo, l.falta, l.emEstoque])).toEqual([
      ["tubo", false, 10, 4, 6, 1, 5], ["fita", true, 0, 3, -3, 0, 7], ["texto:abraçadeira", true, 0, 6, -6, 0, null],
    ]);
    expect(linhas[1].etapas.map((e) => [e.nome, e.usado])).toEqual([["Rede", 2], ["Sem etapa", 1]]);
  });
});
