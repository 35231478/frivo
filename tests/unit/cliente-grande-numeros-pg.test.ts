/**
 * Cinco anos de uma cliente grande (tests/volume/empresa-cliente-grande): 60 mil contas, 20 mil OS, 300 contratos. O
 * mesmo número é o mesmo em toda tela, sem limite escondido. O esperado sai de um laço em centavos à parte do sistema.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/cliente-grande-numeros-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { URL_PG, bancoDeTeste } from "../util/modulos-pg";
import { esperado } from "../volume/empresa-5-anos";
import { CONTRATOS, QTD_GRANDE, semearClienteGrande } from "../volume/empresa-cliente-grande";

vi.setConfig({ testTimeout: 180_000 });
const HOJE = "2026-12-24", AGORA = new Date(`${HOJE}T15:00:00.000Z`), E = "eg";
const LADOS = ["receber", "pagar"] as const, AMBOS = ["receber", "pagar"] as any;
const c = (v: unknown) => Math.round(Number(v) * 100) / 100;
const soma = (xs: number[]) => c(xs.reduce((s, v) => s + v, 0));
const dias = (d: string) => Math.round((Date.parse(d) - Date.parse(HOJE)) / 864e5);
const ANO = { de: "2026-01-01", ate: "2026-12-31" };
const noAno = (_i: number, d: number) => d >= dias(ANO.de) && d <= dias(ANO.ate);

describe.skipIf(!URL_PG)("cliente grande, 5 anos: o mesmo número em toda tela", () => {
  const banco = bancoDeTeste("teste_cliente_grande");
  let p: any;
  beforeAll(async () => {
    p = await banco.subir();
    vi.useFakeTimers({ toFake: ["Date"], now: AGORA });
    await p.empresa.create({ data: { id: E, nome: "Clima Grande (fictícia)", cnpj: "11222333000181", email: "grande@ficticio.test" } });
    await p.usuario.create({ data: { id: "ug", empresaId: E, nome: "Gestora (fictícia)", email: "gestora@ficticio.test", senha: "x", role: "ADMIN" } });
    // A empresa já tem os tipos dela, como na demonstração
    await p.tipoEquipamentoCustom.create({ data: { empresaId: E, nome: "Split" } });
    for (const nome of ["Preventiva", "Corretiva"]) await p.tipoOs.create({ data: { empresaId: E, nome } });
    await semearClienteGrande(p, { empresaId: E, usuarioId: "ug", hoje: HOJE });
  }, 300_000);
  afterAll(async () => { vi.useRealTimers(); await banco.descer(); });

  it("a base tem o tamanho combinado", async () => {
    const n = await Promise.all([p.contaReceber.count(), p.contaPagar.count(), p.ordemServico.count(), p.cliente.count(), p.equipamento.count(), p.contrato.count(), p.tecnico.count()]);
    expect(n).toEqual([30_000, 30_000, QTD_GRANDE.os, QTD_GRANDE.clientes, QTD_GRANDE.equipamentos, CONTRATOS, QTD_GRANDE.tecnicos]);
  });

  it.each(LADOS)("contas a %s de 2026: lista, posição e baixas", async (l) => {
    const e = esperado(l, noAno);
    const m: any = l === "receber" ? await import("@/lib/financeiro/lista-receber-server") : await import("@/lib/financeiro/lista-pagar-server");
    const lista = l === "receber" ? await m.somaDoFiltroReceber(await m.filtroListaReceber(E, ANO, AGORA)) : await m.somaDoFiltroPagar(await m.filtroListaPagar(E, ANO, AGORA));
    expect(lista).toMatchObject({ total: e.valor, aberto: e.aberto });
    const { posicaoDaEmpresa } = await import("@/lib/financeiro/posicao-contas-server");
    expect((await posicaoDaEmpresa(E, { ...ANO, lado: l }, AMBOS, AGORA)).total).toMatchObject({ contas: e.quantidade, emAberto: e.aberto, baixado: e.baixado });
    const { baixasDaEmpresa } = await import("@/lib/financeiro/baixas-server");
    expect(c(((await baixasDaEmpresa(E, { ...ANO, lado: l } as any, AMBOS, AGORA as any)) as any).total.liquido)).toBe(e.baixado);
  });

  it("o realizado de 2026: extrato, fluxo mensal, análise por categorias e categorias por mês", async () => {
    const r = esperado("receber", noAno).baixado, g = esperado("pagar", noAno).baixado;
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const { fluxoMensalDaEmpresa } = await import("@/lib/financeiro/fluxo-caixa-server");
    const { analiseCategoriasDaEmpresa } = await import("@/lib/financeiro/analise-categorias-server");
    const { categoriasMensalDaEmpresa } = await import("@/lib/financeiro/categorias-mensal-server");
    const { saldosDaEmpresa } = await import("@/lib/financeiro/movimentos-server");
    const e: any = await extratoDaEmpresa(E, ANO, AGORA), m = await fluxoMensalDaEmpresa(E, { ano: "2026" }, AGORA);
    expect([e.totais.receitasRealizadas.v, Math.abs(e.totais.despesasRealizadas.v)]).toEqual([r, g]);
    expect([soma(m.meses.map((x) => x.recebimentos.realizado)), soma(m.meses.map((x) => x.pagamentos.realizado))]).toEqual([r, g]);
    const a: any = await analiseCategoriasDaEmpresa(E, ANO as any, AGORA);
    expect([a.totalReceitas, a.totalDespesas]).toEqual([r, g]);
    expect(soma((await categoriasMensalDaEmpresa(E, {} as any, AGORA)).meses.map((x: any) => x.total))).toBe(r);
    expect((await saldosDaEmpresa(E, AGORA)).total).toBe(m.total.saldoFinal.realizado);
  });

  it("a competência de 2026: visão de competência, DRE, centros de custo, margem e os três relatórios de vendas", async () => {
    const r = esperado("receber", noAno), g = esperado("pagar", noAno);
    const { competenciaDaEmpresa } = await import("@/lib/financeiro/competencia-server");
    const { dreDaEmpresa } = await import("@/lib/financeiro/dre-server");
    const { analiseCentrosDaEmpresa } = await import("@/lib/financeiro/centros-analise-server");
    const { margemDaEmpresa } = await import("@/lib/financeiro/margem-server");
    const v = await import("@/lib/financeiro/vendas-relatorios-server");
    const co: any = await competenciaDaEmpresa(E, ANO, AGORA);
    expect([co.totais.receitas.v, co.totais.despesas.v]).toEqual([r.valor, -g.valor]);
    const linha: any = (await dreDaEmpresa(E, "competencia", { ano: "2026" }, AGORA)).linhas.find((x: any) => (x.secao?.id ?? x.id) === "RESULTADO_LIQUIDO");
    expect((linha.secao ?? linha).valores.at(-1)).toBe(c(r.valor - g.valor));
    expect((await analiseCentrosDaEmpresa(E, {}, AGORA)).total).toMatchObject({ receitas: r.valor, despesas: g.valor, saldo: c(r.valor - g.valor) });
    expect(((await margemDaEmpresa(E, { ...ANO, visao: "cliente" } as any, AGORA)) as any).total.receita).toBe(r.valor);
    // O vencido é o da Posição de contas: a previsão de contrato que passou da data não entra
    const { posicaoDaEmpresa } = await import("@/lib/financeiro/posicao-contas-server");
    const vencido = (await posicaoDaEmpresa(E, { ...ANO, lado: "receber" }, AMBOS, AGORA)).total.vencido;
    const total = { vendas: r.quantidade, valor: r.valor, recebido: r.baixado, aberto: r.aberto, vencido };
    expect((await v.relacaoVendasDaEmpresa(E, {}, { exportar: true }, AGORA)).total).toMatchObject(total);
    expect((await v.vendasVendedoresDaEmpresa(E, {}, AGORA)).total).toMatchObject(total);
    expect((await v.vendasClientesDaEmpresa(E, {}, AGORA)).maiores!.total).toMatchObject(total);
  });

  it("o vencido de hoje: inadimplentes, lista, painel financeiro e painel inicial", async () => {
    const { inadimplentesDaEmpresa } = await import("@/lib/financeiro/inadimplentes-server");
    const { resumoFinanceiro } = await import("@/lib/financeiro-server");
    const { dadosReceberPagar } = await import("@/lib/dashboard/visao-geral-server");
    const m = await import("@/lib/financeiro/lista-receber-server");
    const [sql] = await p.$queryRawUnsafe(`SELECT count(*)::int n, sum(valor - coalesce(valor_recebido, 0))::float8 v FROM contas_receber WHERE empresa_id = '${E}' AND excluida_em IS NULL
      AND status::text IN ('A_RECEBER', 'ATRASADO') AND data_vencimento < '${HOJE}'`);
    const i = await inadimplentesDaEmpresa(E, AGORA);
    expect([i.total, i.parcelas]).toEqual([c(sql.v), sql.n]);
    expect((await resumoFinanceiro(E)).vencidoReceber).toMatchObject({ valor: i.total, qtd: i.parcelas });
    expect((await dadosReceberPagar(E, { receber: true, pagar: true } as any, AGORA)).receber!.vencidos).toMatchObject({ valor: i.total, quantidade: i.parcelas });
    expect(((await m.somaDoFiltroReceber(await m.filtroListaReceber(E, { periodo: "todos", card: "VENCIDO" }, AGORA))) as any).aberto).toBe(i.total);
  });
});
