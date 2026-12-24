import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  cardCompetencia, contaDaLinhaCompetencia, diaDaDespesa, diaDaReceita, linhaDaDespesa, linhaDaReceita, lerOrdem, montarCompetencia,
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
    expect(origemDaDespesa({ recebimentoCompraId: "r" })).toBe("COMPRA");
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
  it("auditoria CA: a parte da faixa (Receitas ou Despesas) filtra a lista e a faixa segue com tudo", () => {
    const receitas = montarCompetencia({ ...base, filtros: { card: "RECEITAS" } });
    expect(receitas.visiveis.map((l) => l.id)).toEqual(["cr-a", "cr-c"]);
    expect(receitas.totais.total).toEqual({ v: 500, q: 4 });
    expect(montarCompetencia({ ...base, filtros: { card: "DESPESAS" } }).visiveis.map((l) => l.id)).toEqual(["cp-x", "cp-y"]);
    expect([cardCompetencia("RECEITAS"), cardCompetencia("TOTAL"), cardCompetencia(undefined)]).toEqual(["RECEITAS", undefined, undefined]);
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
    expect(s).toMatch(/db\.contaPagar\.findMany\(\{\s*where: \{\s*empresaId,/);
  });
});

/** Ajuste do F8 com o P1 do pagar: a data de competência e o parcelado da despesa */
describe("F8, com o P1 do pagar: a despesa pela competência e o parcelado uma vez só", () => {
  it("a data de competência vem antes do mês de referência e do vencimento", () => {
    expect(diaDaDespesa({ dataCompetencia: d("2026-11-28"), refAno: 2026, refMes: 12, dataVencimento: d("2027-01-05"), criadoEm: d("2026-10-01") })).toBe("2026-11-28");
    expect(diaDaDespesa({ dataCompetencia: null, refAno: null, refMes: null, dataVencimento: d("2026-12-05"), criadoEm: d("2026-10-01") })).toBe("2026-12-05");
  });

  it("o lançamento parcelado é a 1ª parcela: uma linha, com o valor cheio, \"3x\" e o número sem o /1", () => {
    const l = linhaDaDespesa(despesa("p1", { numero: "CP-2026-0042/1", valorTotal: 100, lancamentoId: "p1", parcelaTotal: 3, valorLancamento: 300 }));
    expect(l).toMatchObject({ condicao: "3x", valor: 300, numero: "CP-2026-0042", contaId: "p1" });
    // A conta à vista e a duplicata da nota (sem lançamento) seguem uma por uma
    expect(linhaDaDespesa(despesa("av", { valorTotal: 40 }))).toMatchObject({ condicao: "1x", valor: 40, numero: "CP-av" });
    expect(linhaDaDespesa(despesa("nf", { numero: "CP-nf/2", parcelaTotal: 3, notaCompraId: "n" }))).toMatchObject({ condicao: "1x", numero: "CP-nf/2", origem: "COMPRA" });
  });

  it("as outras parcelas não entram na lista nem nos totais", () => {
    const vencimentos = ["2026-12-10", "2026-12-20", "2026-12-30"];
    const parcelas = [1, 2, 3].map((n) => despesa(`p${n}`, {
      numero: `CP-9/${n}`, valorTotal: 100, lancamentoId: "p1", parcelaTotal: 3, ...(n === 1 && { valorLancamento: 300 }),
      dataCompetencia: d("2026-12-01"), dataVencimento: d(vencimentos[n - 1]),
    }));
    const c = montarCompetencia({ receitas: [], despesas: parcelas, dias: { de: "2026-12-01", ate: "2026-12-31" }, filtros: {}, ordem: "competencia", dir: "asc" });
    expect(c.visiveis.map((l) => l.id)).toEqual(["cp-p1"]);
    expect(c.totais).toMatchObject({ despesas: { v: -300, q: 1 }, total: { v: -300, q: 1 } });
  });

  it("o servidor lê a competência e entra no parcelado pela 1ª parcela, somando as parcelas não canceladas", () => {
    const s = ler("lib/financeiro/competencia-server.ts");
    expect(s).toContain('{ parcelaNumero: 1, parcelas: { some: { status: { not: "CANCELADO" } } } }');
    expect(s).toContain('faixa("dataCompetencia")');
    // As parcelas vêm da leitura direta (velocidade, 24/12; a igualdade com o Prisma: leitura-direta-pg)
    expect(s).toContain("lerParcelasPagar(empresaId, idsPagar, db)");
    expect(s).toContain("somaCentavos(parcelasPagar.get(d.id)!.map(valorDoLancamentoPagar))");
  });
});

/** Como no Conta Azul: a compra parcelada é um lançamento só, com "3x" na Cond. pagto */
describe("a compra parcelada numa linha só", () => {
  const compra = (n: number, extra: Partial<DespesaCompetencia> = {}) => despesa(`c${n}`, {
    numero: `CP-${n}`, valorTotal: n === 3 ? 33.34 : 33.33, dataCompetencia: "2026-12-04", dataVencimento: `2027-0${n}-04`, parcelaNumero: n, parcelaTotal: 3, notaCompraId: "nf", ...extra,
  });
  const linhas = (d: DespesaCompetencia[]) => montarCompetencia({ receitas: [], despesas: d, dias: { de: "2026-12-01", ate: "2026-12-31" }, filtros: {} });

  it("as três parcelas da nota viram uma linha com a soma no centavo, pela primeira; o Excluir leva as três", () => {
    const m = linhas([compra(3), compra(1), compra(2)]);
    expect(m.visiveis).toHaveLength(1);
    expect(m.visiveis[0]).toMatchObject({ id: "cp-c1", numero: "CP-1", valor: 100, condicao: "3x", origem: "COMPRA", parcelas: [{ id: "c1", numero: "CP-1" }, { id: "c2", numero: "CP-2" }, { id: "c3", numero: "CP-3" }] });
    expect(m.totais.despesas).toEqual({ v: -100, q: 1 });
  });

  it("a do recebimento sem nota também; duas compras não se misturam; a de uma parcela fica 1x", () => {
    const semNota = { notaCompraId: null, recebimentoCompraId: "r1" };
    const m = linhas([compra(1), compra(2), compra(1, { id: "r1a", ...semNota }), compra(2, { id: "r1b", ...semNota }), despesa("u", { dataCompetencia: "2026-12-04", notaCompraId: "n2" })]);
    expect(m.visiveis.map((l) => [l.contaId, l.valor, l.condicao])).toEqual(expect.arrayContaining([["c1", 66.66, "3x"], ["r1a", 66.66, "3x"]]));
    expect(m.visiveis).toHaveLength(3);
    expect(m.visiveis.find((l) => l.contaId === "u")!.condicao).toBe("1x");
  });

  it("a parcela com outra categoria ou outra competência, e a com rateio, ficam na linha delas: a DRE não muda", () => {
    const m = linhas([compra(1, { categoriaId: "a" }), compra(2, { categoriaId: "b" }), compra(3, { categoriaId: "a", rateio: { categorias: ["a", "b"], centros: [] } })]);
    expect(m.visiveis.map((l) => [l.contaId, l.valor])).toEqual(expect.arrayContaining([["c1", 33.33], ["c2", 33.33], ["c3", 33.34]]));
    expect(m.totais.despesas.v).toBe(-100);
  });
});
