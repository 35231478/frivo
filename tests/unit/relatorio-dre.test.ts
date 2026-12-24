/**
 * DRE e Visão de caixa (lib/financeiro/dre.ts): a seção de cada valor sai do código do grupo do plano; os resultados
 * somam as seções de cima; investimentos ficam fora do resultado; análise vertical e horizontal.
 */
import { describe, expect, it } from "vitest";
import {
  analiseHorizontal, analiseVertical, hrefDre, montarDre, rotuloGrupoDre, secaoDoGrupo, SEM_CATEGORIA_DRE, SEM_GRUPO_DRE,
  type CategoriaDre, type LinhaEstruturaDre, type MovimentoDre,
} from "@/lib/financeiro/dre";

const CATEGORIAS: CategoriaDre[] = [
  { id: "g301", nome: "Receitas de Vendas e de Serviços", grupo: true, codigo: "3.01" },
  { id: "g302", nome: "Receitas Financeiras", grupo: true, codigo: "3.02" },
  { id: "g401", nome: "Impostos sobre Vendas e sobre Serviços", grupo: true, codigo: "4.01" },
  { id: "g402", nome: "Despesas com Vendas e Serviços", grupo: true, codigo: "4.02" },
  { id: "g405", nome: "Despesas Administrativas", grupo: true, codigo: "4.05" },
  { id: "g407", nome: "Despesas com Imóvel", grupo: true, codigo: "4.07" },
  { id: "g410", nome: "Despesas Financeiras", grupo: true, codigo: "4.10" },
  { id: "g501", nome: "Bens Imobilizados da Empresa", grupo: true, codigo: "5.01" },
  { id: "servicos", nome: "Receitas de Serviços", grupoId: "g301" },
  { id: "rendimentos", nome: "Rendimentos de Aplicações", grupoId: "g302" },
  { id: "das", nome: "Simples Nacional - DAS", grupoId: "g401" },
  { id: "pecas", nome: "Materiais e peças", grupoId: "g402" },
  { id: "contador", nome: "Contabilidade", grupoId: "g405" },
  { id: "aluguel", nome: "Aluguel", grupoId: "g407" },
  { id: "tarifas", nome: "Tarifas bancárias", grupoId: "g410" },
  { id: "maquinas", nome: "Máquinas e equipamentos", grupoId: "g501" },
  { id: "solta", nome: "A classificar" },
];

const mov = (tipo: "ENTRADA" | "SAIDA", dia: string, valor: number, categoriaId: string | null, centroCustoId: string | null = null): MovimentoDre =>
  ({ tipo, dia, valor, categoriaId, centroCustoId });

const MOVIMENTOS: MovimentoDre[] = [
  mov("ENTRADA", "2026-01-10", 10000, "servicos", "cc-a"),
  mov("ENTRADA", "2026-02-10", 12000, "servicos", "cc-b"),
  mov("SAIDA", "2026-01-20", 600, "das"),
  mov("SAIDA", "2026-01-15", 3000, "pecas", "cc-a"),
  mov("SAIDA", "2026-01-05", 2000, "aluguel"),
  mov("SAIDA", "2026-01-25", 400, "contador"),
  mov("ENTRADA", "2026-01-31", 50, "rendimentos"),
  mov("SAIDA", "2026-01-31", 30, "tarifas"),
  mov("SAIDA", "2026-01-12", 8000, "maquinas"),
  mov("ENTRADA", "2026-01-18", 200, "solta"),
  mov("SAIDA", "2026-01-19", 100, null),
  // Outro ano: fora
  mov("ENTRADA", "2025-12-31", 99999, "servicos"),
];

const porId = (linhas: LinhaEstruturaDre[]) => new Map<string, number[]>(linhas.map((l) => (l.tipo === "secao" ? [l.secao.secao, l.secao.valores] : [l.resultado, l.valores])));

describe("DRE: a seção pelo código do grupo", () => {
  it.each([
    ["3.01", "ENTRADA", "RECEITA_BRUTA"], ["3.02", "ENTRADA", "RECEITAS_FINANCEIRAS"], ["3.03", "ENTRADA", "OUTRAS_RECEITAS"],
    ["4.01", "SAIDA", "DEDUCOES"], ["4.02", "SAIDA", "CUSTOS"], ["4.03", "SAIDA", "DESPESAS_OPERACIONAIS"], ["4.09", "SAIDA", "DESPESAS_OPERACIONAIS"],
    ["4.10", "SAIDA", "DESPESAS_FINANCEIRAS"], ["4.11", "SAIDA", "OUTRAS_DESPESAS"], ["5.01", "SAIDA", "FORA"],
    [null, "ENTRADA", "OUTRAS_RECEITAS"], [null, "SAIDA", "OUTRAS_DESPESAS"], ["9", "SAIDA", "OUTRAS_DESPESAS"],
  ] as const)("%s (%s) → %s", (codigo, lado, secao) => {
    expect(secaoDoGrupo(codigo, lado)).toBe(secao);
  });
});

describe("DRE: montar o ano", () => {
  const d = montarDre({ ano: 2026, movimentos: MOVIMENTOS, categorias: CATEGORIAS });
  const v = porId(d.linhas);

  it("a ordem do CA: seções e resultados, e investimentos por último", () => {
    expect(d.linhas.map((l) => (l.tipo === "secao" ? l.secao.secao : l.resultado))).toEqual([
      "RECEITA_BRUTA", "RECEITA_BRUTA_TOTAL", "DEDUCOES", "RECEITA_LIQUIDA", "CUSTOS", "LUCRO_BRUTO", "DESPESAS_OPERACIONAIS", "RESULTADO_OPERACIONAL",
      "RECEITAS_FINANCEIRAS", "RESULTADO_COM_RECEITAS_FINANCEIRAS", "DESPESAS_FINANCEIRAS", "RESULTADO_FINANCEIRO",
      "OUTRAS_RECEITAS", "RESULTADO_COM_OUTRAS_RECEITAS", "OUTRAS_DESPESAS", "RESULTADO_LIQUIDO", "FORA",
    ]);
    expect(d.quantidade).toBe(11);
  });

  it("janeiro: receita 10.000 − 600 = 9.400; − 3.000 = 6.400; − 2.400 = 4.000; + 50 − 30 + 200 − 100 = 4.120", () => {
    const jan = (k: string) => v.get(k)![0];
    expect([jan("RECEITA_BRUTA_TOTAL"), jan("RESULTADO_FINANCEIRO")]).toEqual([10000, 4020]);
    expect([jan("RESULTADO_COM_RECEITAS_FINANCEIRAS"), jan("RESULTADO_COM_OUTRAS_RECEITAS")]).toEqual([4050, 4220]);
    expect([jan("RECEITA_BRUTA"), jan("DEDUCOES"), jan("RECEITA_LIQUIDA")]).toEqual([10000, -600, 9400]);
    expect([jan("CUSTOS"), jan("LUCRO_BRUTO")]).toEqual([-3000, 6400]);
    expect([jan("DESPESAS_OPERACIONAIS"), jan("RESULTADO_OPERACIONAL")]).toEqual([-2400, 4000]);
    expect([jan("RECEITAS_FINANCEIRAS"), jan("DESPESAS_FINANCEIRAS"), jan("OUTRAS_RECEITAS"), jan("OUTRAS_DESPESAS")]).toEqual([50, -30, 200, -100]);
    expect(jan("RESULTADO_LIQUIDO")).toBe(4120);
    // A máquina comprada é investimento: aparece, mas não mexe no resultado
    expect(jan("FORA")).toBe(-8000);
  });

  it("o total do ano é a soma dos meses, e o outro ano não entra", () => {
    expect(v.get("RECEITA_BRUTA")!.slice(0, 3)).toEqual([10000, 12000, 0]);
    expect(v.get("RECEITA_BRUTA")![12]).toBe(22000);
    expect(v.get("RESULTADO_LIQUIDO")![12]).toBe(16120);
    expect(d.receitaBruta[12]).toBe(22000);
  });

  it("cada seção abre os grupos (código e nome) e as categorias; sem grupo e sem categoria por último", () => {
    const secao = (s: string) => d.linhas.flatMap((l) => (l.tipo === "secao" && l.secao.secao === s ? [l.secao] : []))[0];
    expect(secao("DESPESAS_OPERACIONAIS").grupos.map((g) => g.rotulo)).toEqual(["04.1 Despesas Administrativas", "04.2 Despesas com Imóvel"]);
    expect(secao("DESPESAS_OPERACIONAIS").grupos[1].categorias.map((c) => [c.rotulo, c.valores[0]])).toEqual([["Aluguel", -2000]]);
    expect(secao("OUTRAS_DESPESAS").grupos.map((g) => [g.rotulo, g.categorias.map((c) => c.rotulo)])).toEqual([[SEM_GRUPO_DRE, [SEM_CATEGORIA_DRE]]]);
    expect(secao("OUTRAS_RECEITAS").grupos.map((g) => [g.rotulo, g.categorias.map((c) => c.rotulo)])).toEqual([[SEM_GRUPO_DRE, ["A classificar"]]]);
    expect(secao("CUSTOS").grupos[0].rotulo).toBe("03.1 Despesas com Vendas e Serviços");
  });

  it("numeração da DRE gerencial do Conta Azul: seções 01 a 08, grupos 02.1…, totais com T", () => {
    expect(d.linhas.map((l) => (l.tipo === "secao" ? l.secao.rotulo : l.rotulo))).toEqual([
      "01 Receitas operacionais", "01T Receita bruta", "02 Deduções da receita bruta", "02T Receita líquida",
      "03 Custos dos serviços e das vendas", "03T Lucro bruto", "04 Despesas operacionais", "04T Resultado operacional",
      "05 Receitas financeiras", "05T Resultado com receitas financeiras", "06 Despesas financeiras", "06T Resultado antes das não operacionais",
      "07 Outras receitas não operacionais", "07T Resultado com outras receitas", "08 Outras despesas não operacionais", "08T Resultado líquido", "Investimentos e financiamentos (fora do resultado)",
    ]);
    // fora do resultado: sem número, com o código do plano; sem grupo: sem número
    expect(rotuloGrupoDre("FORA", 0, { id: "g", nome: "Investimentos", codigo: "5.01" })).toBe("5.01 Investimentos");
    expect(rotuloGrupoDre("DEDUCOES", 0, null)).toBe(SEM_GRUPO_DRE);
    expect(rotuloGrupoDre("DEDUCOES", 1, { id: "r", nome: "x", rotulo: "Retenções na fonte (pelo cliente)" })).toBe("02.2 Retenções na fonte (pelo cliente)");
  });

  it("por centro de custo: só os valores daquele centro", () => {
    const a = porId(montarDre({ ano: 2026, movimentos: MOVIMENTOS, categorias: CATEGORIAS, centro: "cc-a" }).linhas);
    expect(a.get("RECEITA_BRUTA")![12]).toBe(10000);
    expect(a.get("CUSTOS")![12]).toBe(-3000);
    expect(a.get("RESULTADO_LIQUIDO")![12]).toBe(7000);
  });

  it("sem lançamento: tudo zero, as seções sem grupos e sem a linha de investimentos", () => {
    const vazio = montarDre({ ano: 2026, movimentos: [], categorias: CATEGORIAS });
    expect(vazio.quantidade).toBe(0);
    expect(vazio.linhas.some((l) => l.tipo === "secao" && l.secao.secao === "FORA")).toBe(false);
    expect(vazio.linhas.every((l) => (l.tipo === "secao" ? l.secao.valores : l.valores).every((x) => x === 0))).toBe(true);
  });
});

describe("DRE: análises e endereço", () => {
  it("vertical: sobre a receita bruta da coluna; sem receita, sem análise", () => {
    expect(analiseVertical(-3000, 10000)).toBe(-30);
    expect(analiseVertical(4120, 10000)).toBe(41.2);
    expect(analiseVertical(100, 0)).toBeNull();
  });
  it("horizontal: a variação sobre o mês anterior; sem valor antes, sem análise", () => {
    expect(analiseHorizontal(12000, 10000)).toBe(20);
    expect(analiseHorizontal(-3300, -3000)).toBe(-10);
    expect(analiseHorizontal(500, 0)).toBeNull();
  });
  it("o endereço de cada base", () => {
    expect(hrefDre("competencia", 2026)).toBe("/financeiro/relatorios/dre?ano=2026");
    expect(hrefDre("caixa", 2026, "cc-a")).toBe("/financeiro/relatorios/visao-de-caixa?ano=2026&centro=cc-a");
  });
});
