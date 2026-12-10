import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  contaDaLinhaCompetencia, diaDaDespesa, diaDaReceita, linhaDaDespesa, linhaDaReceita, lerOrdem, montarCompetencia,
  origemDaDespesa, origemDaReceita, somaCompetencia, type DespesaCompetencia, type ReceitaCompetencia,
} from "@/lib/financeiro/competencia";

/** F8 (docs/fluxo-extrato/proposta.md, Parte 5): a Visão de competência, regras puras */
const ler = (f: string) => readFileSync(f, "utf8");
const d = (s: string) => new Date(`${s}T00:00:00Z`);
const receita = (id: string, extra: Partial<ReceitaCompetencia> = {}): ReceitaCompetencia => ({
  id, numero: `CR-${id}`, descricao: `Receita ${id}`, valor: 100, status: "A_RECEBER", criadoEm: d("2026-11-20"),
  dataVencimento: d("2026-12-10"), nome: "Hospital Santa Clara", ...extra,
});
const despesa = (id: string, extra: Partial<DespesaCompetencia> = {}): DespesaCompetencia => ({
  id, numero: `CP-${id}`, descricao: `Despesa ${id}`, valorTotal: 40, status: "PENDENTE", criadoEm: d("2026-11-20"),
  dataVencimento: d("2026-12-05"), nome: "Imobiliária", ...extra,
});

describe("F8: a data de competência", () => {
  it("receita: a competência; sem ela, o vencimento; sem os dois, o dia em que foi criada", () => {
    expect(diaDaReceita({ dataCompetencia: d("2026-11-30"), dataVencimento: d("2026-12-10"), criadoEm: d("2026-11-01") })).toBe("2026-11-30");
    expect(diaDaReceita({ dataCompetencia: null, dataVencimento: d("2026-12-10"), criadoEm: d("2026-11-01") })).toBe("2026-12-10");
    expect(diaDaReceita({ dataCompetencia: null, dataVencimento: null, criadoEm: d("2026-11-01") })).toBe("2026-11-01");
  });
  it("despesa da repetição: o dia do vencimento dentro do mês dela; sem mês, o vencimento", () => {
    expect(diaDaDespesa({ refAno: 2026, refMes: 11, dataVencimento: d("2026-12-05"), criadoEm: d("2026-10-01") })).toBe("2026-11-05");
    expect(diaDaDespesa({ refAno: 2026, refMes: 2, dataVencimento: d("2026-03-31"), criadoEm: d("2026-01-01") })).toBe("2026-02-28");
    expect(diaDaDespesa({ refAno: 2026, refMes: 7, dataVencimento: null, criadoEm: d("2026-01-01") })).toBe("2026-07-01");
    expect(diaDaDespesa({ refAno: null, refMes: null, dataVencimento: d("2026-12-05"), criadoEm: d("2026-01-01") })).toBe("2026-12-05");
  });
});

describe("F8: a linha", () => {
  it("origem com os nomes do Conta Azul: Venda, Compra, Lançamento financeiro", () => {
    expect(origemDaReceita({ medicaoId: "m" })).toBe("VENDA");
    expect(origemDaReceita({ orcamentoId: "o" })).toBe("VENDA");
    expect(origemDaReceita({ contratoId: "c" })).toBe("VENDA");
    expect(origemDaReceita({ projetoId: "p" })).toBe("VENDA");
    expect(origemDaReceita({})).toBe("LANCAMENTO");
    expect(origemDaDespesa({ notaCompraId: "n" })).toBe("COMPRA");
    expect(origemDaDespesa({ pedidoCompraId: "p" })).toBe("COMPRA");
    expect(origemDaDespesa({})).toBe("LANCAMENTO");
  });
  it("condição: 1x; o lançamento parcelado uma vez só, com o número de parcelas e o valor cheio; a repetição marcada", () => {
    const parcelado = linhaDaReceita(receita("lp", { status: "PARCELADO", parcelaTotal: 3, valor: 900 }));
    expect([parcelado.condicao, parcelado.valor, parcelado.repeticao]).toEqual(["3x", 900, false]);
    expect(linhaDaReceita(receita("ct", { contratoId: "k", refAno: 2026, refMes: 12 })).repeticao).toBe(true);
    const rec = linhaDaDespesa(despesa("al", { recorrenciaId: "r", refAno: 2026, refMes: 12 }));
    expect([rec.id, rec.condicao, rec.repeticao, rec.tipo, rec.href]).toEqual(["cp-al", "1x", true, "SAIDA", "/financeiro/contas-pagar/al"]);
    expect(linhaDaReceita(receita("a")).href).toBe("/financeiro/contas-receber?conta=a");
  });
  it("o id da linha diz a lista e a conta", () => {
    expect(contaDaLinhaCompetencia("cr-abc")).toEqual({ lista: "receber", id: "abc" });
    expect(contaDaLinhaCompetencia("cp-abc")).toEqual({ lista: "pagar", id: "abc" });
    expect(contaDaLinhaCompetencia("ar-abc")).toBeNull();
  });
});

describe("F8: a lista e os totais", () => {
  const base = {
    receitas: [
      receita("a", { valor: 500, medicaoId: "m" }),
      receita("b", { valor: 300, dataCompetencia: d("2026-11-28") }),
      receita("c", { valor: 200, descricao: "Manutenção preventiva" }),
    ],
    despesas: [despesa("x", { valorTotal: 150, notaCompraId: "n" }), despesa("y", { valorTotal: 50, nome: "Energia" })],
    dias: { de: "2026-12-01", ate: "2026-12-31" },
  };

  it("só o que é do período; receitas, despesas com sinal e o total", () => {
    const c = montarCompetencia({ ...base, filtros: {} });
    // A receita "b" é de novembro (a competência dela), mesmo vencendo em dezembro
    expect(c.visiveis.map((l) => l.id)).toEqual(["cp-x", "cp-y", "cr-a", "cr-c"]);
    expect(c.totais).toEqual({ receitas: { v: 700, q: 2 }, despesas: { v: -200, q: 2 }, total: { v: 500, q: 4 } });
    expect(c.pessoas).toEqual(["Energia", "Hospital Santa Clara", "Imobiliária"]);
  });
  it("filtros: origem, busca sem acento, cliente/fornecedor; os totais seguem os filtros", () => {
    expect(montarCompetencia({ ...base, filtros: { origem: "COMPRA" } }).visiveis.map((l) => l.id)).toEqual(["cp-x"]);
    expect(montarCompetencia({ ...base, filtros: { busca: "manutencao" } }).visiveis.map((l) => l.id)).toEqual(["cr-c"]);
    const energia = montarCompetencia({ ...base, filtros: { pessoa: "Energia" } });
    expect([energia.visiveis.map((l) => l.id), energia.totais.total.v]).toEqual([["cp-y"], -50]);
  });
  it("ordem: competência (a receita antes da despesa no mesmo dia), origem e valor com sinal", () => {
    const porData = montarCompetencia({ ...base, filtros: {} }).visiveis.map((l) => [l.dia, l.id]);
    expect(porData).toEqual([["2026-12-05", "cp-x"], ["2026-12-05", "cp-y"], ["2026-12-10", "cr-a"], ["2026-12-10", "cr-c"]]);
    expect(montarCompetencia({ ...base, filtros: {}, ordem: "valor", dir: "desc" }).visiveis.map((l) => l.id)).toEqual(["cr-a", "cr-c", "cp-y", "cp-x"]);
    expect(montarCompetencia({ ...base, filtros: {}, ordem: "origem" }).visiveis.map((l) => l.origem)).toEqual(["COMPRA", "LANCAMENTO", "LANCAMENTO", "VENDA"]);
    expect(lerOrdem("valor")).toBe("valor");
    expect(lerOrdem("qualquer")).toBe("competencia");
  });
  it("a soma dos selecionados vai com sinal", () => {
    expect(somaCompetencia([{ tipo: "ENTRADA", valor: 100.1 }, { tipo: "SAIDA", valor: 0.2 }])).toBe(99.9);
  });
});

describe("F8: onde fica", () => {
  it("a página, o Imprimir e o Exportar pedem a permissão do Fluxo de caixa e usam a mesma função; o menu tem Visão de competência", () => {
    for (const f of ["app/(dashboard)/financeiro/competencia/page.tsx", "app/(dashboard)/financeiro/competencia/imprimir/page.tsx"]) {
      const s = ler(f);
      expect(s).toContain('"financeiro", "fluxoCaixa"');
      expect(s).toMatch(/competenciaDaEmpresa\(empresaId, sp[,)]/);
    }
    expect(ler("app/api/financeiro/competencia/exportar/route.ts")).toContain('exigirPermissao("financeiro", "fluxoCaixa")');
    expect(ler("components/layout/sidebar.tsx")).toContain('{ href: "/financeiro/competencia", icone: CalendarRange, label: "Visão de competência", modulo: "financeiro", acao: "fluxoCaixa" }');
    expect(ler("components/financeiro/competencia-view.tsx")).toContain('<h1 className="page-title">Competência</h1>');
  });
  it("o servidor busca só da empresa e deixa a renegociação fora (vale a cobrança original)", () => {
    const s = ler("lib/financeiro/competencia-server.ts");
    expect(s).toMatch(/db\.contaReceber\.findMany\(\{\s*where: \{[\s\S]*?empresaId, excluidaEm: null, status: \{ not: "CANCELADO" \}, lancamentoId: null,/);
    expect(s).toContain("AND: [NAO_E_RENEGOCIACAO,");
    expect(s).toMatch(/db\.contaPagar\.findMany\(\{\s*where: \{\s*empresaId, status: \{ not: "CANCELADO" \}/);
  });
});
