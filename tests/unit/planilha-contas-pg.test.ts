/**
 * Velocidade (24/12): as contas da planilha de Contas a receber e de Contas a pagar, lidas direto
 * (lib/financeiro/planilha-contas-server), são as mesmas que o `include` do Prisma trazia, campo a campo e na ordem pedida.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/planilha-contas-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Prisma, TipoContrato } from "@prisma/client";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";

vi.setConfig({ testTimeout: 60_000 });
const AGORA = new Date("2026-12-22T15:00:00.000Z");
const comNumeros = (v: any): any =>
  Prisma.Decimal.isDecimal(v) ? Number(v) : v instanceof Date || v === null || typeof v !== "object" ? v
    : Array.isArray(v) ? v.map(comNumeros) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, comNumeros(x)]));

const RELACOES = {
  medicao: { select: { numero: true, avulsa: true } }, orcamento: { select: { codigo: true } }, contrato: { select: { numero: true, dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true } },
  projeto: { select: { numero: true } }, projetoMedicao: { select: { numero: true } }, _count: { select: { renegociadas: true } },
} as const;
const RATEIOS = {
  orderBy: [{ ordem: "asc" }, { id: "asc" }],
  select: { categoriaId: true, valor: true, percentual: true, categoria: { select: { nome: true } }, centros: { orderBy: { id: "asc" }, select: { centroCustoId: true, valor: true, percentual: true, centroCusto: { select: { nome: true } } } } },
};
const documentos = (c: any) => ({
  medicaoId: c.medicaoId, orcamentoId: c.orcamentoId, contratoId: c.contratoId, projetoId: c.projetoId, projetoMedicaoId: c.projetoMedicaoId, projetoRetencao: c.projetoRetencao,
  medicaoNumero: c.medicao?.numero ?? null, medicaoAvulsa: c.medicao?.avulsa ?? null, orcamentoCodigo: c.orcamento?.codigo ?? null, contratoNumero: c.contrato?.numero ?? null,
  projetoNumero: c.projeto?.numero ?? null, projetoMedicaoNumero: c.projetoMedicao?.numero ?? null, temRenegociadas: c._count.renegociadas > 0,
});
const so = (c: any, campos: readonly string[]) => Object.fromEntries(campos.map((k) => [k, c[k]]));
const CAMPOS_RECEBER = ["id", "numero", "descricao", "status", "valor", "valorRecebido", "valorPerda", "clienteCnpj", "categoriaId", "categoria", "banco", "nsu", "codigoReferencia", "formaPagamento",
  "dataVencimento", "previsaoRecebimento", "dataRecebimento", "dataCompetencia", "criadoEm", "parcelaNumero", "parcelaTotal", "recorrenciaId", "recorrenciaNumero", "refAno", "refMes",
  "cliente", "recorrencia", "contaBancaria", "centroCusto", "rateios"] as const;
const CAMPOS_PAGAR = ["id", "numero", "descricao", "status", "valorTotal", "valorPago", "saldoRestante", "fornecedorId", "fornecedor", "fornecedorCnpj", "tecnicoId", "categoriaId", "codigoReferencia",
  "formaPagamento", "dataVencimento", "previsaoPagamento", "dataPagamento", "dataCompetencia", "agendadoEm", "criadoEm", "parcelaNumero", "parcelaTotal", "recorrenciaId", "notaCompraId",
  "pedidoCompraId", "recebimentoCompraId", "reembolsoTipo", "fornecedorCadastro", "contaBancaria", "centroCusto", "notaCompra", "pedidoCompra", "rateios"] as const;

describe.skipIf(!URL_PG)("contas da planilha: o mesmo do include do Prisma", () => {
  const banco = bancoDeTeste("teste_planilha_contas");
  let p: any, l: typeof import("@/lib/financeiro/planilha-contas-server");
  beforeAll(async () => {
    p = await banco.subir();
    const { montarEmpresaConferencia, montarOperacaoConferencia } = await import("./helpers/empresa-conferencia");
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    for (const [i, e] of ["e1", "e2"].entries()) {
      await p.empresa.create({ data: { id: e, nome: `Clima Planilha ${i + 1}`, cnpj: `1234567800017${i}`, email: `${e}@planilha.exemplo` } });
      await p.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `u@${e}.exemplo`, senha: "x" } });
    }
    await montarEmpresaConferencia(p, { empresaId: "e1", usuarioId: "u-e1" });
    await montarOperacaoConferencia(p, { empresaId: "e2", usuarioId: "u-e2" });
    const e = { empresaId: "e1" }, dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
    const cliente = (await p.cliente.findFirst({ where: e })).id, conta = (await p.contaBancaria.findFirst({ where: e })).id;
    await p.contrato.create({ data: { id: "pl-ct", ...e, clienteId: cliente, numero: "pl-ct", tipo: Object.values(TipoContrato)[0], dataInicio: dia("2026-04-01") } });
    await p.contaReceberRecorrencia.create({ data: { id: "pl-rep", ...e, clienteId: cliente, descricao: "Aluguel", valor: 10, diaVencimento: 5, primeiroVencimento: dia("2026-01-05"), competenciaInicial: dia("2026-01-01"), ocorrencias: 12 } });
    for (const n of [1, 2]) {
      await p.categoriaFinanceira.create({ data: { id: `pl-cat-${n}`, ...e, nome: `Planilha ${n}`, tipo: "RECEITA" } });
      await p.centroCusto.create({ data: { id: `pl-cc-${n}`, ...e, nome: `Centro planilha ${n}` } });
    }
    const receber = (id: string, d: object) => p.contaReceber.create({ data: { id, ...e, clienteId: cliente, numero: id, descricao: `=Borda ${id}`, valor: 1234.57, dataVencimento: dia("2026-08-10"), status: "A_RECEBER", ...d } });
    await receber("pl-r1", { clienteId: null, categoria: "Texto antigo", banco: "Banco antigo", dataVencimento: null, nsu: "000123" });
    await receber("pl-r2", { recorrenciaId: "pl-rep", recorrenciaNumero: 7, previsaoRecebimento: dia("2026-08-15"), dataCompetencia: dia("2026-07-01"), contaBancariaId: conta, centroCustoId: "pl-cc-1", formaPagamento: "PIX" });
    // O contrato está no lançamento, e as parcelas não têm documento próprio
    await receber("pl-r3", { contratoId: "pl-ct", refAno: 2026, refMes: 8, status: "PARCELADO", parcelaTotal: 2 });
    for (const n of [1, 2]) await receber(`pl-r3-${n}`, { lancamentoId: "pl-r3", parcelaNumero: n, parcelaTotal: 2 });
    await receber("pl-r4", {});
    await receber("pl-r5", { status: "RENEGOCIADO", renegociadaEmId: "pl-r4" });
    await receber("pl-r6", { status: "PERDA", valorPerda: 34.57, valorRecebido: 1200, dataRecebimento: new Date("2026-08-31T23:59:59.999Z") });
    // Cobrança a cada 4 meses (#1725): jan, mai e set de 2026
    await p.contrato.create({ data: { id: "pl-ct4", ...e, clienteId: cliente, numero: "pl-ct4", tipo: Object.values(TipoContrato)[0], dataInicio: dia("2026-01-01"), dataFim: dia("2026-12-31"), periodicidade: "TRIMESTRAL", intervaloMeses: 4 } });
    await receber("pl-r7", { contratoId: "pl-ct4", refAno: 2026, refMes: 5 });
    const pagar = (id: string, d: object) => p.contaPagar.create({ data: { id, ...e, numero: id, fornecedor: "", descricao: `Borda ${id}`, valorTotal: 900.09, saldoRestante: 900.09, dataVencimento: dia("2026-08-20"), status: "PENDENTE", ...d } });
    await p.fornecedor.create({ data: { id: "pl-for", ...e, nome: "Peças Ágil", documento: "12345678000190", ativo: false } });
    await pagar("pl-p1", { fornecedorId: "pl-for", fornecedor: "Nome antigo", contaBancariaId: conta, centroCustoId: "pl-cc-2", agendadoEm: new Date("2026-08-01T02:30:00.000Z") });
    await pagar("pl-p2", { fornecedor: "Só o texto", fornecedorCnpj: "12.345.678/0001-90", valorPago: 100.1, saldoRestante: 799.99, status: "PAGO_PARCIAL", dataPagamento: new Date("2026-08-21T01:00:00.000Z") });
    await pagar("pl-p3", { reembolsoTipo: "GRUPO" });
    for (const [t, daConta, id] of [["contaReceberRateio", { contaReceberId: "pl-r2" }, "r"], ["contaPagarRateio", { contaPagarId: "pl-p1" }, "p"]] as const) {
      for (const n of [1, 2]) await p[t].create({ data: { id: `pl-${id}${3 - n}`, ...e, ...daConta, categoriaId: `pl-cat-${n}`, valor: 450.05, percentual: 50.0004, ordem: n,
        centros: { create: n === 1 ? [2, 1].map((c) => ({ id: `pl-${id}-${c}`, empresaId: "e1", centroCustoId: `pl-cc-${c}`, valor: 225.03, percentual: 50 })) : [] } } });
    }
    l = await import("@/lib/financeiro/planilha-contas-server");
  }, 240_000);
  afterAll(async () => { vi.useRealTimers(); await banco.descer(); });

  it.each(["e1", "e2"])("contas a receber (%s)", async (empresaId) => {
    const doc = { medicaoId: true, orcamentoId: true, contratoId: true, projetoId: true, projetoMedicaoId: true, projetoRetencao: true, ...RELACOES };
    const contas = comNumeros(await p.contaReceber.findMany({ where: { empresaId }, orderBy: { numero: "desc" }, include: {
      cliente: { select: { nome: true, nomeFantasia: true, cpfCnpj: true } }, recorrencia: { select: { ocorrencias: true } }, contaBancaria: { select: { nome: true } }, centroCusto: { select: { nome: true } },
      rateios: RATEIOS, ...RELACOES, lancamento: { select: doc },
    } }));
    const vigencia = (c: any) => c.contrato && so(c.contrato, ["dataInicio", "dataFim", "periodicidade", "intervaloMeses"]);
    const ids = contas.map((c: any) => c.id);
    if (empresaId === "e1") expect(ids.length).toBeGreaterThan(8);
    expect(await l.receberDaPlanilha(empresaId, ids)).toEqual(contas.map((c: any) => ({ ...so(c, CAMPOS_RECEBER), ...documentos(c), contrato: vigencia(c), lancamento: c.lancamento && documentos(c.lancamento) })));
    expect(await l.receberDaPlanilha("outra", ids)).toEqual([]);
    expect(await l.receberDaPlanilha(empresaId, [])).toEqual([]);
  });

  it("contrato de 4 em 4 meses: o número da parcela na planilha é o da tela", async () => {
    const { serieDaConta } = await import("@/lib/financeiro/serie");
    const { numeroNoConjunto } = await import("@/lib/financeiro/parcelas");
    const [c] = await l.receberDaPlanilha("e1", ["pl-r7"]);
    expect(c.contrato?.intervaloMeses).toBe(4);
    expect(numeroNoConjunto(serieDaConta(c))).toBe("2/3");
  });

  it.each(["e1", "e2"])("contas a pagar (%s)", async (empresaId) => {
    const contas = comNumeros(await p.contaPagar.findMany({ where: { empresaId }, orderBy: { numero: "desc" }, include: {
      centroCusto: { select: { nome: true } }, fornecedorCadastro: { select: { id: true, nome: true, documento: true, ativo: true } }, contaBancaria: { select: { nome: true } },
      notaCompra: { select: { numero: true } }, pedidoCompra: { select: { numero: true } }, despesaCampo: { select: { id: true } }, _count: { select: { despesasReembolso: true, fechamentoLinhas: true } }, rateios: RATEIOS,
    } }));
    const ids = contas.map((c: any) => c.id);
    expect(await l.pagarDaPlanilha(empresaId, ids)).toEqual(contas.map((c: any) => ({
      ...so(c, CAMPOS_PAGAR), deDespesa: !!c.despesaCampo || c._count.despesasReembolso > 0, deFechamento: c._count.fechamentoLinhas > 0,
    })));
    expect(await l.pagarDaPlanilha("outra", ids)).toEqual([]);
  });
});
