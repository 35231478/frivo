/**
 * O sigilo da folha com as regras dos números (22/12): no filtro de uma categoria ou de um centro, a conta com rateio
 * soma só a parte filtrada, e os juros da baixa entram na data dela. Quem não tem a permissão Folha vê a folha numa linha,
 * com o MESMO total de quem tem, e nenhum valor de uma pessoa sai na linha juntada.
 *
 * As contas à mão (dezembro de 2026):
 *   F1 Bruno, paga: 3.000,01 = Salários 1.800,01 (centro A 1.000,01 + centro B 800,00) + Aluguel 1.200,00 (centro A); juros 50,00
 *   F2 Carla, em aberto: 1.000,03, Salários, centro B, sem rateio
 *   F3 Diego, em aberto: 2.000,05 = Salários 1.500,05 (centro B) + Aluguel 500,00 (centro A)
 *   N1 aluguel comum, em aberto: 700,00, centro A
 *   Aluguel: 1.200,00 + 500,00 + 700,00 = 2.400,00, sem os juros. Centro A: 1.000,01 + 1.200,00 + 500,00 + 700,00 = 3.400,01.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

vi.setConfig({ testTimeout: 60_000 });
const banco = bancoDeTeste("teste_sigilo_folha_rateio");
const AGORA = new Date("2026-12-22T15:00:00Z");
const MES = { mes: "2026-12" };
const D = (s: string) => new Date(`${s}T00:00:00Z`);
const cent = (v: unknown) => Math.round(Number(v ?? 0) * 100);
const SEGREDOS = ["Bruno", "Carla", "Diego", "CP-1"];
const semSegredo = (v: unknown) => { const t = JSON.stringify(v); for (const s of SEGREDOS) expect(t.includes(s), s).toBe(false); };
const FILTROS = [{}, { categoria: "sal" }, { categoria: "alu" }, { centro: "A" }, { centro: "B" }, { categoria: "alu", centro: "A" }, { categoria: "alu", centro: "B" }, { categoria: "jur" }] as { categoria?: string; centro?: string }[];

describe.skipIf(!URL_PG)("sigilo da folha com rateio e encargo (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    vi.useFakeTimers({ now: AGORA, toFake: ["Date"] });
    prisma = await banco.subir();
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictícia", cnpj: "1", email: "e@clima.ficticio" } });
    await prisma.contaBancaria.create({ data: { id: "b1", empresaId: "e1", nome: "Banco Fictício", saldoInicial: 50000, saldoInicialEm: D("2026-12-01") } });
    await prisma.centroCusto.createMany({ data: ["A", "B"].map((id) => ({ id, empresaId: "e1", nome: `Centro ${id}` })) });
    await prisma.categoriaFinanceira.createMany({ data: [["sal", "Salários"], ["alu", "Aluguel"], ["jur", "Juros pagos"]].map(([id, nome]) => ({ id, empresaId: "e1", nome, tipo: "DESPESA" })) });
    await prisma.categoriaPadrao.create({ data: { empresaId: "e1", operacao: "JUROS_PAGOS", categoriaId: "jur" } });
    const conta = (id: string, numero: string, fornecedor: string, valor: number, mais: object) => prisma.contaPagar.create({ data: {
      id, empresaId: "e1", numero, fornecedor, descricao: `Pagamento de ${fornecedor}`, valorTotal: valor, valorPago: 0, saldoRestante: valor, status: "PENDENTE",
      dataVencimento: D("2026-12-28"), dataCompetencia: D("2026-12-05"), contaBancariaId: "b1", ...mais,
    } });
    const rateio = (linhas: [string, number, [string, number][]][], total: number) => ({ rateios: { create: linhas.map(([categoriaId, valor, centros], ordem) => ({
      empresaId: "e1", categoriaId, valor, percentual: (valor / total) * 100, ordem,
      centros: { create: centros.map(([centroCustoId, v]) => ({ empresaId: "e1", centroCustoId, valor: v, percentual: (v / valor) * 100 })) },
    })) } });
    await conta("f1", "CP-101", "Bruno", 3050.01, { categoriaId: "sal", centroCustoId: "A", status: "PAGO_TOTAL", valorPago: 3050.01, saldoRestante: 0, dataVencimento: D("2026-12-05"), dataPagamento: D("2026-12-05"),
      ...rateio([["sal", 1800.01, [["A", 1000.01], ["B", 800]]], ["alu", 1200, [["A", 1200]]]], 3000.01) });
    await conta("f2", "CP-102", "Carla", 1000.03, { categoriaId: "sal", centroCustoId: "B" });
    await conta("f3", "CP-103", "Diego", 2000.05, { categoriaId: "sal", centroCustoId: "B", ...rateio([["sal", 1500.05, [["B", 1500.05]]], ["alu", 500, [["A", 500]]]], 2000.05) });
    await conta("n1", "CP-201", "Imobiliária", 700, { categoriaId: "alu", centroCustoId: "A" });
    await prisma.pagamentoContaPagar.create({ data: { id: "pg1", contaPagarId: "f1", valor: 3050.01, jurosMulta: 50, dataPagamento: D("2026-12-05"), formaPagamento: "PIX", contaBancariaId: "b1" } });
  }, 240_000);
  afterAll(async () => { vi.useRealTimers(); await banco.descer(); });

  it("Contas a pagar: a lista mais a linha da folha soma a mesma parte", async () => {
    const l = await import("@/lib/financeiro/lista-pagar-server");
    for (const f of FILTROS) {
      const com = await l.somaDoFiltroPagar(await l.filtroListaPagar("e1", { ...MES, ...f }, AGORA));
      const fs = await l.filtroListaPagar("e1", { ...MES, ...f }, AGORA, true);
      const sem = await l.somaDoFiltroPagar(fs), folha = await l.resumoDaFolha(fs);
      for (const k of ["total", "pago", "aberto"] as const) expect(cent(sem[k]) + cent(folha?.[k]), `${JSON.stringify(f)} ${k}`).toBe(cent(com[k]));
    }
  });

  it("extrato: cards e saldo iguais em todos os filtros, sem nome", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    for (const f of FILTROS) {
      const [com, sem] = await Promise.all([extratoDaEmpresa("e1", { ...MES, ...f }, AGORA), extratoDaEmpresa("e1", { ...MES, ...f }, AGORA, undefined, { semFolha: true })]);
      semSegredo(sem);
      expect([sem.saldoAnterior, sem.saldoFinal, sem.totais], JSON.stringify(f)).toEqual([com.saldoAnterior, com.saldoFinal, com.totais]);
    }
  });

  it("competência: totais iguais em todos os filtros; o aluguel dá 2.400,00 e os juros da baixa aparecem sem nome", async () => {
    const { competenciaDaEmpresa } = await import("@/lib/financeiro/competencia-server");
    for (const f of FILTROS) {
      const [com, sem] = await Promise.all([competenciaDaEmpresa("e1", { ...MES, ...f }, AGORA), competenciaDaEmpresa("e1", { ...MES, ...f }, AGORA, undefined, { semFolha: true })]);
      semSegredo(sem);
      const soma = (c: typeof com) => c.visiveis.reduce((s, l) => s + cent(l.valor), 0);
      expect(soma(sem), JSON.stringify(f)).toBe(soma(com));
      if (f.categoria === "alu" && !f.centro) expect(soma(sem)).toBe(240000);
      if (f.categoria === "jur") expect(soma(sem)).toBe(5000);
    }
  });

  it("relação de contas: os chips somam o mesmo, e a linha juntada não leva o rateio de ninguém", async () => {
    const { relacaoContasDaEmpresa, parcelasDaRelacao } = await import("@/lib/financeiro/relacao-contas-server");
    const { chipsDaUrl, filtrarParcelas, niveisDaUrl } = await import("@/lib/financeiro/relacao-contas");
    for (const filtro of ["vencimento", "competencia", "baixa"] as const) {
      const p = { mes: "2026-12", filtro, lados: ["pagar" as const], ...chipsDaUrl({}), ...niveisDaUrl({}) };
      const com = await parcelasDaRelacao("e1", p, AGORA), sem = await parcelasDaRelacao("e1", p, AGORA, true);
      semSegredo(sem);
      expect(sem.filter((x) => x.descricao === "Folha de pagamento").every((x) => x.rateio === undefined)).toBe(true);
      for (const f of FILTROS) {
        const chips = { ...chipsDaUrl({}), ...(f.categoria && { categorias: [f.categoria] }), ...(f.centro && { centros: [f.centro] }) };
        const soma = (ps: typeof com) => { const v = filtrarParcelas(ps, chips); return [v.reduce((s, x) => s + x.aberto, 0), v.reduce((s, x) => s + x.baixado, 0)]; };
        expect(soma(sem), `${filtro} ${JSON.stringify(f)}`).toEqual(soma(com));
      }
      semSegredo(await relacaoContasDaEmpresa("e1", p, AGORA, true));
    }
  });

  it("lançamentos por centro de custo: os mesmos totais, com a folha somada", async () => {
    const { lancamentosCentrosDaEmpresa } = await import("@/lib/financeiro/centros-analise-server");
    for (const f of FILTROS) {
      const [com, sem] = await Promise.all([lancamentosCentrosDaEmpresa("e1", { ...MES, ...f }, { exportar: true }, AGORA), lancamentosCentrosDaEmpresa("e1", { ...MES, ...f }, { exportar: true, semFolha: true }, AGORA)]);
      semSegredo(sem);
      expect([sem.total.despesas, sem.total.saldo], JSON.stringify(f)).toEqual([com.total.despesas, com.total.saldo]);
    }
  });

  it("posição por fornecedor: a folha numa pessoa só, com o mesmo total", async () => {
    const { parcelasDaPosicao } = await import("@/lib/financeiro/relacao-contas-server");
    const [com, sem] = await Promise.all([parcelasDaPosicao("e1", null, "pagar"), parcelasDaPosicao("e1", null, "pagar", true)]);
    semSegredo(sem);
    const soma = (ps: typeof com) => [ps.reduce((s, x) => s + x.aberto, 0), ps.reduce((s, x) => s + x.baixado, 0)];
    expect(soma(com)).toEqual([370008, 305001]);
    expect(soma(sem)).toEqual(soma(com));
    expect([...new Set(sem.map((x) => x.nome))].sort()).toEqual(["Folha de pagamento", "Imobiliária"]);
  });

  it("faturas do cartão: a folha paga no cartão sai sem nome, e a fatura tem o mesmo total", async () => {
    await prisma.contaBancaria.create({ data: { id: "cartao", empresaId: "e1", nome: "Cartão Fictício", tipo: "CARTAO_CREDITO", diaFechamento: 25, diaVencimento: 5 } });
    for (const [i, nome, valor] of [[1, "Bruno", 111.11], [2, "Carla", 222.22]] as const) {
      await prisma.contaPagar.create({ data: {
        id: `k${i}`, empresaId: "e1", numero: `CP-11${i}`, fornecedor: nome, descricao: `Adiantamento de ${nome}`, valorTotal: valor, valorPago: valor, saldoRestante: 0, status: "PAGO_TOTAL",
        dataVencimento: D("2026-12-10"), dataCompetencia: D("2026-12-10"), categoriaId: "sal", contaBancariaId: "cartao",
        pagamentos: { create: { id: `pk${i}`, valor, dataPagamento: D("2026-12-10"), formaPagamento: "PIX", contaBancariaId: "cartao" } },
      } });
    }
    const { faturasDaConta } = await import("@/lib/financeiro/fatura-cartao-server");
    const [com, sem] = [await faturasDaConta("e1", "cartao", AGORA), await faturasDaConta("e1", "cartao", AGORA, undefined, true)];
    if (!com.ok || !sem.ok) throw new Error("sem fatura");
    expect(JSON.stringify(com)).toContain("Bruno");
    semSegredo(sem);
    expect(JSON.stringify(sem)).toContain("333.33");
    const totais = (f: typeof com) => f.faturas.map((x) => Object.fromEntries(Object.entries(x).filter(([, v]) => typeof v === "number" || typeof v === "string")));
    expect(totais(sem)).toEqual(totais(com));
  });
});
