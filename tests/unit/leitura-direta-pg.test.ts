/**
 * Velocidade (24/12): a leitura direta das listas grandes do financeiro (lib/financeiro/leitura-direta) devolve, campo a
 * campo, o mesmo que o `select` do Prisma, e só o que é da empresa. A base é a da conferência dos números, com as bordas:
 * parcelado, repetição, contrato com e sem fim, rateio com centros, encargo nas baixas, sem cliente e sem fornecedor.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/leitura-direta-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Prisma, TipoContrato } from "@prisma/client";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";
import { compararSemAcento, compararTexto } from "@/lib/ordem-texto";

vi.setConfig({ testTimeout: 60_000 });
const AGORA = new Date("2026-12-22T15:00:00.000Z");

/** Os decimais do Prisma como número, para comparar com a leitura direta */
const comNumeros = (v: any): any =>
  Prisma.Decimal.isDecimal(v) ? Number(v) : v instanceof Date || v === null || typeof v !== "object" ? v
    : Array.isArray(v) ? v.map(comNumeros) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, comNumeros(x)]));

const CLIENTE = { select: { nome: true, nomeFantasia: true } };
const FORNECEDOR = { fornecedorId: true, fornecedor: true, fornecedorCnpj: true, fornecedorCadastro: { select: { id: true, nome: true, documento: true, ativo: true } } };
const RECEBER = {
  id: true, numero: true, descricao: true, valor: true, valorRecebido: true, status: true, dataVencimento: true, previsaoRecebimento: true, excluidaEm: true, contaBancariaId: true,
  categoriaId: true, categoria: true, centroCustoId: true, parcelaNumero: true, parcelaTotal: true, recorrenciaNumero: true, recorrencia: { select: { ocorrencias: true } },
  contratoId: true, refAno: true, refMes: true, contrato: { select: { dataInicio: true, dataFim: true, periodicidade: true, intervaloMeses: true } }, cliente: CLIENTE,
};
const PAGAR = {
  id: true, numero: true, descricao: true, valorTotal: true, saldoRestante: true, status: true, dataVencimento: true, previsaoPagamento: true, contaBancariaId: true, categoriaId: true, centroCustoId: true, ...FORNECEDOR,
};

describe("comparadores de texto criados uma vez", () => {
  it("a mesma ordem do localeCompare", () => {
    const nomes = ["Água Viva", "agua viva", "Zélia", "zelia", "Émerson", "emerson", "Ana 10", "Ana 9", "", "-", "Ção", "cão", "Cao", "ç"];
    expect([...nomes].sort(compararTexto)).toEqual([...nomes].sort((a, b) => a.localeCompare(b, "pt-BR")));
    expect([...nomes].sort(compararSemAcento)).toEqual([...nomes].sort((a, b) => a.localeCompare(b, "pt-BR", { sensitivity: "base" })));
  });
});

describe.skipIf(!URL_PG)("leitura direta: o mesmo do select do Prisma", () => {
  const banco = bancoDeTeste("teste_leitura_direta");
  let p: any, l: typeof import("@/lib/financeiro/leitura-direta");
  beforeAll(async () => {
    p = await banco.subir();
    const { montarEmpresaConferencia, montarOperacaoConferencia } = await import("./helpers/empresa-conferencia");
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    for (const [i, e] of ["e1", "e2"].entries()) {
      await p.empresa.create({ data: { id: e, nome: `Clima Direto ${i + 1}`, cnpj: `1234567800018${i}`, email: `${e}@direto.exemplo` } });
      await p.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `u@${e}.exemplo`, senha: "x" } });
    }
    await montarEmpresaConferencia(p, { empresaId: "e1", usuarioId: "u-e1" });
    await montarOperacaoConferencia(p, { empresaId: "e2", usuarioId: "u-e2" });
    const e = { empresaId: "e1" }, dia = (d: string) => new Date(`${d}T00:00:00.000Z`);
    const cliente = (await p.cliente.findFirst({ where: e })).id;
    const [c1, c2] = await Promise.all([1, 2].map((n) => p.categoriaFinanceira.create({ data: { id: `ld-cat-${n}`, ...e, nome: `Direta ${n}`, tipo: "RECEITA" } })));
    const [k1, k2] = await Promise.all([1, 2].map((n) => p.centroCusto.create({ data: { id: `ld-cc-${n}`, ...e, nome: `Centro direto ${n}` } })));
    await p.fornecedor.create({ data: { id: "ld-for", ...e, nome: "Peças Ágil", documento: null, ativo: false } });
    for (const [id, fim] of [["ld-ct1", null], ["ld-ct2", dia("2027-03-31")]] as const) {
      await p.contrato.create({ data: { id, ...e, clienteId: cliente, numero: id, tipo: Object.values(TipoContrato)[0], dataInicio: dia("2026-04-01"), dataFim: fim, intervaloMeses: fim ? 4 : null } });
    }
    await p.contaReceberRecorrencia.create({ data: { id: "ld-rep", ...e, clienteId: cliente, descricao: "Aluguel", valor: 10, diaVencimento: 5, primeiroVencimento: dia("2026-01-05"), competenciaInicial: dia("2026-01-01"), ocorrencias: 12 } });
    const receber = (id: string, d: object) => p.contaReceber.create({ data: { id, ...e, clienteId: cliente, numero: id, descricao: `Borda ${id}`, valor: 1234.57, dataVencimento: dia("2026-08-10"), status: "A_RECEBER", ...d } });
    await receber("ld-r1", { clienteId: null, categoria: "Texto antigo", dataVencimento: null });
    await receber("ld-r2", { recorrenciaId: "ld-rep", recorrenciaNumero: 7, previsaoRecebimento: dia("2026-08-15"), dataCompetencia: dia("2026-07-01") });
    await receber("ld-r3", { contratoId: "ld-ct1", refAno: 2026, refMes: 8, categoriaId: c1.id, centroCustoId: k1.id });
    await receber("ld-r4", { contratoId: "ld-ct2", refAno: 2026, refMes: 9 });
    await receber("ld-r5", { status: "PARCELADO", parcelaTotal: 3 });
    for (const [n, extra] of [[1, {}], [2, { status: "CANCELADO" }], [3, { excluidaEm: new Date("2026-08-11T12:34:56.789Z") }]] as const) await receber(`ld-r5-${n}`, { lancamentoId: "ld-r5", parcelaNumero: n, parcelaTotal: 3, valor: 411.53, ...extra });
    await p.contaReceberRecebimento.create({ data: { id: "ld-b1", ...e, contaReceberId: "ld-r3", valor: 1200.01, jurosMulta: 3.33, desconto: 1.1, tarifa: 0.9, data: new Date("2026-08-10T02:59:59.999Z") } });
    await p.contaReceberRecebimento.create({ data: { id: "ld-b2", ...e, contaReceberId: "ld-r1", valor: 0.07, data: dia("2026-08-10"), estornadoEm: new Date("2026-08-12T10:00:00.001Z") } });
    for (const [n, cat, centros] of [[1, c2.id, [k2.id, k1.id]], [0, c1.id, []]] as const) {
      await p.contaReceberRateio.create({ data: { id: `ld-rr${n}`, ...e, contaReceberId: "ld-r3", categoriaId: cat, valor: 617.29, percentual: 50.0004, ordem: n,
        centros: { create: centros.map((c, i) => ({ id: `ld-rr${n}-${9 - i}`, empresaId: "e1", centroCustoId: c, valor: 308.65 - i / 100, percentual: 33.3333 })) } } });
    }
    const pagar = (id: string, d: object) => p.contaPagar.create({ data: { id, ...e, numero: id, fornecedor: "", descricao: `Borda ${id}`, valorTotal: 900.09, saldoRestante: 900.09, dataVencimento: dia("2026-08-20"), status: "PENDENTE", ...d } });
    await pagar("ld-p1", { fornecedorId: "ld-for", fornecedor: "Nome antigo" });
    await pagar("ld-p2", { fornecedor: "Só o texto", fornecedorCnpj: "12.345.678/0001-90", previsaoPagamento: dia("2026-08-25"), refAno: 2026, refMes: 7 });
    await pagar("ld-p3", { parcelaNumero: 1, parcelaTotal: 2 });
    await p.contaPagar.update({ where: { id: "ld-p3" }, data: { lancamentoId: "ld-p3" } });
    await pagar("ld-p3-2", { parcelaNumero: 2, parcelaTotal: 2, lancamentoId: "ld-p3" });
    await pagar("ld-p3-3", { lancamentoId: "ld-p3", status: "CANCELADO" });
    for (const [id, conta, d] of [["ld-g1", "ld-p1", { jurosMulta: 5.55, desconto: 1.23 }], ["ld-g2", "ld-p1", {}], ["ld-g3", "ld-p3-2", { desconto: 2 }], ["ld-g4", "ld-p1", { jurosMulta: 9, estornadoEm: dia("2026-08-22") }]] as const) {
      await p.pagamentoContaPagar.create({ data: { id, contaPagarId: conta, valor: 100.1, dataPagamento: new Date("2026-08-21T23:30:00.123Z"), ...d } });
    }
    await p.contaPagarRateio.create({ data: { id: "ld-pr1", ...e, contaPagarId: "ld-p1", categoriaId: c1.id, valor: 900.09, percentual: 100, centros: { create: [{ empresaId: "e1", centroCustoId: k1.id, valor: 900.09, percentual: 100 }] } } });
    l = await import("@/lib/financeiro/leitura-direta");
  }, 240_000);
  afterAll(async () => { vi.useRealTimers(); await banco.descer(); });

  const idsDaBase = async (modelo: string, where: object) => (await p[modelo].findMany({ where, select: { id: true }, orderBy: { id: "desc" } })).map((x: any) => x.id) as string[];
  /** O que o Prisma devolve, na ordem dos ids pedidos */
  const doPrisma = async (modelo: string, ids: string[], select: object) => {
    const porId = new Map((await p[modelo].findMany({ where: { id: { in: ids } }, select })).map((x: any) => [x.id, comNumeros(x)]));
    return ids.map((id) => porId.get(id));
  };

  it.each(["e1", "e2"])("contas, recebimentos e pagamentos, na ordem pedida (%s)", async (empresaId) => {
    const doPagar = { contaPagar: { empresaId } };
    for (const [modelo, where, ler, select] of [
      ["contaReceber", { empresaId }, l.lerContasReceber, RECEBER],
      ["contaPagar", { empresaId }, l.lerContasPagar, PAGAR],
      ["contaReceberRecebimento", { empresaId }, l.lerRecebimentos, { id: true, valor: true, jurosMulta: true, desconto: true, tarifa: true, data: true, estornadoEm: true, contaBancariaId: true, contaReceber: { select: RECEBER } }],
      ["pagamentoContaPagar", doPagar, l.lerPagamentos, { id: true, valor: true, dataPagamento: true, estornadoEm: true, contaBancariaId: true, contaPagar: { select: PAGAR } }],
    ] as const) {
      const ids = await idsDaBase(modelo, where);
      if (empresaId === "e1") expect(ids.length, modelo).toBeGreaterThan(3);
      expect(await (ler as any)(empresaId, ids, p), modelo).toEqual(await doPrisma(modelo, ids, select));
      expect(await (ler as any)("outra", ids, p), modelo).toEqual([]);
      expect(await (ler as any)(empresaId, [], p), modelo).toEqual([]);
    }
  });

  it("receitas e despesas da competência, com as parcelas e os encargos das baixas", async () => {
    const rs = await idsDaBase("contaReceber", { empresaId: "e1" }), ps = await idsDaBase("contaPagar", { empresaId: "e1" });
    const receitas = await doPrisma("contaReceber", rs, {
      id: true, numero: true, descricao: true, valor: true, status: true, dataCompetencia: true, dataVencimento: true, criadoEm: true, parcelaTotal: true, medicaoId: true, orcamentoId: true, contratoId: true,
      projetoId: true, refAno: true, refMes: true, projetoMedicaoId: true, projetoRetencao: true, categoriaId: true, categoria: true, centroCustoId: true, cliente: CLIENTE,
      medicao: { select: { numero: true, avulsa: true } }, orcamento: { select: { codigo: true } }, contrato: { select: { numero: true } }, projeto: { select: { numero: true } }, projetoMedicao: { select: { numero: true } },
    });
    expect(await l.lerReceitas("e1", rs, p)).toEqual(receitas.map(({ medicao, orcamento, contrato, projeto, projetoMedicao, ...r }: any) => ({
      ...r, medicaoNumero: medicao?.numero ?? null, medicaoAvulsa: medicao?.avulsa ?? null, orcamentoCodigo: orcamento?.codigo ?? null, contratoNumero: contrato?.numero ?? null,
      projetoNumero: projeto?.numero ?? null, projetoMedicaoNumero: projetoMedicao?.numero ?? null,
    })));
    const baixas = { where: { estornadoEm: null }, select: { jurosMulta: true, desconto: true } };
    const { valorDoLancamentoPagar } = await import("@/lib/financeiro/encargos-baixa");
    const despesas = await doPrisma("contaPagar", ps, {
      id: true, numero: true, descricao: true, valorTotal: true, status: true, dataCompetencia: true, dataVencimento: true, criadoEm: true, lancamentoId: true, parcelaNumero: true, parcelaTotal: true, recorrenciaId: true,
      refAno: true, refMes: true, notaCompraId: true, pedidoCompraId: true, recebimentoCompraId: true, categoriaId: true, centroCustoId: true, ...FORNECEDOR, pagamentos: baixas,
    });
    // A baixa sem encargo não muda o valor do lançamento: a leitura direta nem a traz
    const semPagamentos = ({ pagamentos, ...d }: any) => ({ ...d, lancamento: valorDoLancamentoPagar({ valorTotal: d.valorTotal, pagamentos }) });
    const lidas = await l.lerDespesas("e1", ps, p);
    expect(lidas.map(semPagamentos)).toEqual(despesas.map(semPagamentos));
    expect(semPagamentos(lidas.find((d) => d.id === "ld-p1")).lancamento).toBe(895.77);

    const pr = await p.contaReceber.findMany({ where: { empresaId: "e1" }, select: { id: true, parcelas: { where: { excluidaEm: null, status: { not: "CANCELADO" } }, select: { valor: true } } } });
    const ordenar = (v: number[]) => [...v].sort((a, b) => a - b);
    expect(Object.fromEntries([...await l.lerParcelasReceber("e1", rs, p)].map(([k, v]) => [k, ordenar(v)])))
      .toEqual(Object.fromEntries(pr.filter((c: any) => c.parcelas.length).map((c: any) => [c.id, ordenar(c.parcelas.map((x: any) => Number(x.valor)))])));
    const pp = await p.contaPagar.findMany({ where: { empresaId: "e1" }, select: { id: true, parcelas: { where: { status: { not: "CANCELADO" } }, select: { valorTotal: true, pagamentos: baixas } } } });
    expect(Object.fromEntries([...await l.lerParcelasPagar("e1", ps, p)].map(([k, v]) => [k, ordenar(v.map(valorDoLancamentoPagar))])))
      .toEqual(Object.fromEntries(pp.filter((c: any) => c.parcelas.length).map((c: any) => [c.id, ordenar(c.parcelas.map(valorDoLancamentoPagar))])));
  });

  it("o Extrato que marca só a página mostra o mesmo que marcando todas as linhas", async () => {
    const { extratoDaEmpresa, marcarLinhas } = await import("@/lib/financeiro/extrato-server");
    const ler = (sp: Record<string, string>, marcasDepois: boolean) => extratoDaEmpresa("e1", { periodo: "ano", ...sp }, AGORA, p, { marcasDepois });
    // Um pagamento com comprovante e conciliado: a base não traz nenhum
    const conta = await p.contaBancaria.findFirst({ where: { empresaId: "e1" } });
    await p.pagamentoContaPagar.update({ where: { id: "ld-g2" }, data: { comprovante: "data:image/png;base64,AA==", contaBancariaId: conta.id } });
    await p.extratoImportacao.create({ data: { id: "ld-imp", empresaId: "e1", contaBancariaId: conta.id, arquivoNome: "ago.ofx" } });
    await p.extratoItem.create({ data: { id: "ld-item", empresaId: "e1", contaBancariaId: conta.id, importacaoId: "ld-imp", data: new Date("2026-08-21"), valor: -100.1, descricao: "PIX", idBanco: "ld-1", situacao: "CONCILIADO" } });
    await p.conciliacao.create({ data: { empresaId: "e1", extratoItemId: "ld-item", pagamentoId: "ld-g2" } });
    const [todas, depois] = [await ler({}, false), await ler({}, true)];
    expect([todas.marcadas, depois.marcadas]).toEqual([true, false]);
    expect(depois.totais).toEqual(todas.totais);
    for (const marca of ["parcela", "conciliada", "comprovante", "rateio"] as const) expect(todas.visiveis.some((l) => l[marca]), marca).toBe(true);
    // Página por página, como a tela
    for (let i = 0; i < depois.visiveis.length; i += 10) await marcarLinhas("e1", depois.visiveis.slice(i, i + 10), depois.filtros, p);
    expect(depois.visiveis).toEqual(todas.visiveis);
    // A conciliação decide quais linhas aparecem: marca todas. Categoria e centro dependem só do rateio: o resto fica com a página
    expect(await ler({ conciliacao: "CONCILIADO" }, true)).toEqual(await ler({ conciliacao: "CONCILIADO" }, false));
    for (const sp of [{ categoria: "ld-cat-1" }, { centro: "ld-cc-1" }] as Record<string, string>[]) {
      const [tudo, pagina] = [await ler(sp, false), await ler(sp, true)];
      expect(tudo.visiveis.length).toBeGreaterThan(0);
      expect([tudo.marcadas, pagina.marcadas]).toEqual([true, false]);
      expect(pagina.totais).toEqual(tudo.totais);
      expect(pagina.visiveis.map((l) => [l.id, l.parte ?? l.valor])).toEqual(tudo.visiveis.map((l) => [l.id, l.parte ?? l.valor]));
      // Marcar a página por cima não soma nem reduz a parte filtrada outra vez
      await marcarLinhas("e1", pagina.visiveis, pagina.filtros, p);
      expect(pagina.visiveis).toEqual(tudo.visiveis);
    }
  });

  it("o rateio com os centros, na ordem da tela", async () => {
    const { SELECT_RATEIO_PARTE, linhasDoRateio } = await import("@/lib/financeiro/rateio-parte");
    for (const [modelo, lista] of [["contaReceber", "receber"], ["contaPagar", "pagar"]] as const) {
      const contas = await p[modelo].findMany({ where: { empresaId: "e1", rateios: { some: {} } }, select: { id: true, rateios: SELECT_RATEIO_PARTE } });
      expect(contas.length).toBeGreaterThan(0);
      const ids = await idsDaBase(modelo, { empresaId: "e1" });
      expect(Object.fromEntries(await l.lerRateios("e1", lista, ids, p))).toEqual(Object.fromEntries(contas.map((c: any) => [c.id, linhasDoRateio(c.rateios)])));
      expect((await l.lerRateios("e2", lista, ids, p)).size).toBe(0);
    }
  });
});
