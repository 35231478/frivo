/**
 * Volume e tempo (4ª rodada): o que passou a ser lido em lote ou somado no banco devolve o mesmo que a regra de origem,
 * lançamento a lançamento. A base é a da conferência dos números, com as bordas de dia e de estorno.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/leitura-em-lote-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";
import { diaMais, lerPeriodo } from "@/lib/periodo";

vi.setConfig({ testTimeout: 60_000 });
const AGORA_CONFERENCIA = new Date("2026-12-22T15:00:00.000Z");
type Mov = { tipo: string; dia: string; contaBancariaId: string | null; valor: number };
const chave = (m: Mov) => `${m.dia}|${m.contaBancariaId ?? ""}`;
/** Soma em centavos por dia e conta: a entrada mais, a saída menos (o banco devolve o líquido do dia) */
const porDia = (ms: readonly Mov[]) => {
  const s = new Map<string, number>();
  for (const m of ms) s.set(chave(m), (s.get(chave(m)) ?? 0) + Math.round(m.valor * 100) * (m.tipo === "SAIDA" ? -1 : 1));
  return Object.fromEntries([...s].filter(([, v]) => v !== 0).sort(([a], [b]) => a.localeCompare(b)));
};

describe.skipIf(!URL_PG)("leitura em lote: o mesmo resultado da regra de origem", () => {
  const banco = bancoDeTeste("teste_lote");
  let p: any;
  beforeAll(async () => {
    p = await banco.subir();
    // Depois de subir: o ajudante carrega o Prisma, que lê o endereço do banco de teste
    const { montarEmpresaConferencia, montarOperacaoConferencia } = await import("./helpers/empresa-conferencia");
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA_CONFERENCIA });
    for (const [i, e] of ["e1", "e2"].entries()) {
      await p.empresa.create({ data: { id: e, nome: `Clima Lote ${i + 1}`, cnpj: `1234567800019${i}`, email: `${e}@lote.exemplo` } });
      await p.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `u@${e}.exemplo`, senha: "x" } });
    }
    await montarEmpresaConferencia(p, { empresaId: "e1", usuarioId: "u-e1" });
    await montarOperacaoConferencia(p, { empresaId: "e2", usuarioId: "u-e2" });
    // As bordas: instante perto da meia-noite de Brasília, virada do mês e do ano, estorno, cancelada, excluída e recebida antiga
    const cliente = (await p.cliente.findFirst({ where: { empresaId: "e1" } })).id;
    const conta = (await p.contaBancaria.findFirst({ where: { empresaId: "e1" } })).id;
    const receber = (id: string, extra: object) => p.contaReceber.create({ data: { id, empresaId: "e1", clienteId: cliente, numero: `L-${id}`, descricao: "Borda", valor: 33.33, dataVencimento: new Date("2026-11-30T00:00:00Z"), ...extra } });
    const baixa = (id: string, data: string, extra: object = {}) => p.contaReceberRecebimento.create({ data: { id: `b-${id}`, empresaId: "e1", contaReceberId: id, data: new Date(data), valor: 33.33, jurosMulta: 0.07, desconto: 0.02, tarifa: 1.99, contaBancariaId: conta, ...extra } });
    for (const [id, dia, extra, daConta] of [
      ["l1", "2026-12-01T02:59:59.999Z", {}, {}], ["l2", "2026-12-01T03:00:00.000Z", {}, {}], ["l3", "2026-12-01T00:00:00.000Z", { contaBancariaId: null }, {}],
      ["l4", "2026-01-01T00:00:00.001Z", {}, {}], ["l5", "2026-11-10T00:00:00.000Z", { estornadoEm: new Date("2026-11-11T12:00:00Z") }, {}],
      ["l6", "2026-11-10T00:00:00.000Z", {}, { status: "CANCELADO" }], ["l7", "2026-11-10T00:00:00.000Z", {}, { excluidaEm: new Date("2026-11-12T12:00:00Z") }],
    ] as const) { await receber(id, daConta); await baixa(id, dia, extra); }
    await receber("antiga", { status: "RECEBIDO", dataRecebimento: new Date("2026-11-01T01:30:00Z") });
    await receber("antiga-dia", { status: "RECEBIDO", dataRecebimento: new Date("2026-11-01T00:00:00Z") });
  }, 240_000);
  afterAll(async () => { vi.useRealTimers(); await banco.descer(); });

  it.each(["e1", "e2"])("movimentos somados por dia no banco = os lançamentos, um a um (%s)", async (empresa) => {
    const { fontesDoRealizado, movimentosSomadosPorDia } = await import("@/lib/financeiro/movimentos-server");
    const { movimentosRealizados } = await import("@/lib/financeiro/movimentos");
    const todas = porDia(movimentosRealizados(await fontesDoRealizado(empresa, { dias: null, gte: null, lt: null }, p)));
    if (empresa === "e1") expect(Object.keys(todas).length).toBeGreaterThan(10);
    expect(porDia(await movimentosSomadosPorDia(empresa, null, p))).toEqual(todas);
    for (const [de, ate] of [["2026-11-01", "2026-11-30"], ["2026-12-01", "2026-12-31"], ["2025-12-31", "2026-01-01"], [undefined, "2026-10-31"], ["2026-11-30", undefined]] as const) {
      const f = lerPeriodo({ de, ate }, AGORA_CONFERENCIA);
      expect(porDia(await movimentosSomadosPorDia(empresa, { de: de ?? null, ate: ate ?? null }, p)), `${de} a ${ate}`).toEqual(porDia(movimentosRealizados(await fontesDoRealizado(empresa, f, p), f.dias)));
    }
  });

  it("o extrato de um mês começa no saldo em que o mês anterior termina, com o saldo inicial no meio", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const ver = async (de: string, ate: string) => { const r: any = await extratoDaEmpresa("e1", { de, ate }, AGORA_CONFERENCIA, p); return r.extrato ?? r; };
    for (const corte of ["2026-01-01", "2026-10-15", "2026-11-01", "2026-12-01"]) {
      const inteiro = await ver("2025-01-01", "2026-12-31"), fim = await ver(corte, "2026-12-31"), comeco = await ver("2025-01-01", diaMais(corte, -1));
      expect(fim.saldoFinal, corte).toBe(inteiro.saldoFinal);
      expect(fim.saldoAnterior, corte).toBe(comeco.saldoFinal);
    }
  });

  it("orçamento com fatura: em lote, os mesmos três caminhos da consulta um a um", async () => {
    const { orcamentoJaFaturado, orcamentosComFatura } = await import("@/lib/faturamento-os");
    const cliente = (await p.cliente.findFirst({ where: { empresaId: "e1" } })).id;
    const base = { empresaId: "e1", clienteId: cliente, criadoPorId: "u-e1" };
    const casos = ["livre", "item", "itemDaOs", "relatorio", "cancelada"];
    for (const c of casos) {
      await p.orcamento.create({ data: { ...base, id: `o-${c}`, codigo: `L-${c}`, nome: c, tokenPublico: `t-${c}` } });
      await p.ordemServico.create({ data: { ...base, id: `s-${c}`, numero: `L-${c}`, descricao: c, orcamentoOrigemId: `o-${c}` } });
      if (c === "livre") continue;
      await p.medicao.create({ data: { id: `m-${c}`, empresaId: "e1", clienteId: cliente, numero: `L-${c}`, tokenPublico: `tm-${c}`, status: c === "cancelada" ? "CANCELADA" : "RASCUNHO" } });
      if (c === "relatorio") await p.relatorioOs.create({ data: { numero: "L-1", escopo: "MEDICAO_COMPLETA", mesReferencia: 11, anoReferencia: 2026, tokenPublico: "tr-1", id: `r-${c}`, empresaId: "e1", ordemServicoId: `s-${c}`, medicaoId: `m-${c}` } });
      else await p.medicaoItem.create({ data: { medicaoId: `m-${c}`, descricao: c, valorUnitario: 10, valorTotal: 10, ...(c === "itemDaOs" ? { ordemServicoId: `s-${c}` } : { orcamentoId: `o-${c}` }) } });
    }
    const ids = (await p.orcamento.findMany({ select: { id: true } })).map((o: any) => o.id) as string[];
    const umAUm: string[] = [];
    for (const id of ids) if (await orcamentoJaFaturado(id)) umAUm.push(id);
    expect([...(await orcamentosComFatura(ids))].sort()).toEqual(umAUm.sort());
    expect(umAUm).toEqual(expect.arrayContaining(["o-item", "o-itemDaOs", "o-relatorio"]));
    expect(umAUm).not.toEqual(expect.arrayContaining(["o-livre"]));
    expect(umAUm).not.toEqual(expect.arrayContaining(["o-cancelada"]));
  });

  it("itens a cobrar de várias OS: os mesmos de cada OS", async () => {
    const { itensFaturaveisDaOs, itensFaturaveisDasOs } = await import("@/lib/faturamento-os");
    for (const c of ["livre", "item"]) await p.osItemOrcamento.createMany({ data: [
      { ordemServicoId: `s-${c}`, descricao: "Feito", quantidade: 1, valorUnitario: 10.01, valorTotal: 10.01, executado: true },
      { ordemServicoId: `s-${c}`, descricao: "Não feito", quantidade: 1, valorUnitario: 5, valorTotal: 5, executado: false }] });
    const ids = (await p.ordemServico.findMany({ select: { id: true } })).map((o: any) => o.id) as string[];
    const lote = await itensFaturaveisDasOs(ids);
    for (const id of ids) {
      const { itens, adicionais } = lote.get(id)!;
      expect({ itens, adicionais }, id).toEqual(await itensFaturaveisDaOs(id));
    }
    expect(lote.get("s-livre")!.itens.map((i: any) => i.descricao)).toEqual(["Feito"]);
  });

  it("posição de contas: as mesmas pessoas e valores das parcelas completas", async () => {
    const { parcelasDaPosicao, parcelasPorData } = await import("@/lib/financeiro/relacao-contas-server");
    const so = (ps: any[]) => ps.map((x) => [x.lado, x.nome, x.pessoa, x.vencimento, x.aberto, x.baixado, x.perda].join("|")).sort();
    for (const lado of ["receber", "pagar"] as const) for (const dias of [null, { de: "2026-11-01", ate: "2026-11-30" }]) {
      const completas = await parcelasPorData("e1", { dias, filtro: "vencimento", lados: [lado] });
      expect(completas.length).toBeGreaterThan(0);
      expect(so(await parcelasDaPosicao("e1", dias, lado))).toEqual(so(completas));
    }
  });
});
