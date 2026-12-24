/**
 * Caçada, 37ª volta: nos relatórios de vendas, a venda renegociada segue a conta nova até o fim. A renegociada duas
 * vezes e a que teve uma parcela renegociada saíam "Recebida" com nada recebido; e a venda juntada com outra de fora do
 * período ficava com a conta nova inteira. PostgreSQL real.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { bancoDeTeste, URL_PG } from "../util/modulos-pg";

vi.setConfig({ testTimeout: 60_000 });
const banco = bancoDeTeste("teste_vendas_renegociadas");
const E = "vr-e", AGORA = new Date("2026-12-21T15:00:00.000Z");
const dia = (d: string) => new Date(`${d}T00:00:00.000Z`);

describe.skipIf(!URL_PG)("as vendas renegociadas", () => {
  let db: any, renegociar: any, relacao: any, n = 0;
  const conta = (extra: object = {}) => db.contaReceber.create({ data: {
    empresaId: E, clienteId: "vr-c", numero: `CR-${++n}`, descricao: `Venda ${n}`, valor: 1000, status: "A_RECEBER", dataVencimento: dia("2026-12-10"), dataCompetencia: dia("2026-12-05"), ...extra,
  } });
  const trocar = async (ids: string[], valores: [string, number][]) => {
    await db.$transaction((tx: any) => renegociar(tx, { empresaId: E, contaIds: ids, plano: valores.map(([d, valor]) => ({ vencimento: d, valor })), usuarioId: null }));
    return (await db.contaReceber.findUnique({ where: { id: ids[0] } })).renegociadaEmId as string;
  };
  const venda = async (id: string, sp: object = { de: "2026-12-01", ate: "2026-12-31" }) => {
    const c = await db.contaReceber.findUnique({ where: { id } });
    const r = await relacao(E, sp, { exportar: true }, AGORA);
    const l = r.linhas.find((x: any) => x.descricao === c.descricao);
    return [l.valor, l.recebido, l.aberto, l.vencido, l.situacao];
  };

  beforeAll(async () => {
    db = await banco.subir();
    ({ renegociar } = await import("@/lib/financeiro/renegociacao-server"));
    ({ relacaoVendasDaEmpresa: relacao } = await import("@/lib/financeiro/vendas-relatorios-server"));
    await db.empresa.create({ data: { id: E, nome: "Clima (fictícia)", cnpj: "12.345.678/0001-90", email: "e@ficticio.test" } });
    await db.cliente.create({ data: { id: "vr-c", empresaId: E, nome: "Cliente (fictício)" } });
  }, 180_000);
  afterAll(() => banco.descer());

  it("renegociada duas vezes: o que falta está na última conta", async () => {
    const c = await conta();
    const segunda = await trocar([c.id], [["2026-12-28", 1000]]);
    expect(await venda(c.id)).toEqual([1000, 0, 1000, 0, "aberto"]);
    await trocar([segunda], [["2026-12-15", 400], ["2027-01-15", 600]]);
    expect(await venda(c.id)).toEqual([1000, 0, 1000, 400, "vencida"]);
  });

  it("a parcela renegociada segue a conta nova", async () => {
    const l = await conta({ status: "PARCELADO" });
    const parcela = (valor: number, extra: object) => conta({ lancamentoId: l.id, valor, ...extra });
    await parcela(500, { status: "RECEBIDO", valorRecebido: 500, dataRecebimento: dia("2026-12-10") });
    const p2 = await parcela(500, {});
    await trocar([p2.id], [["2027-02-10", 500]]);
    expect(await venda(l.id)).toEqual([1000, 500, 500, 0, "aberto"]);
  });

  it("a previsão de contrato que passou da data fica em aberto, sem virar vencida, como na Posição de contas", async () => {
    const { posicaoDaEmpresa } = await import("@/lib/financeiro/posicao-contas-server");
    const out = { de: "2026-10-01", ate: "2026-10-31" };
    const prevista = await conta({ status: "PREVISTO", valor: 700, dataCompetencia: dia("2026-10-05"), dataVencimento: dia("2026-10-10") });
    const cobrada = await conta({ valor: 300, dataCompetencia: dia("2026-10-06"), dataVencimento: dia("2026-10-11") });
    expect(await venda(prevista.id, out)).toEqual([700, 0, 700, 0, "aberto"]);
    expect(await venda(cobrada.id, out)).toEqual([300, 0, 300, 300, "vencida"]);
    const { total } = await relacao(E, out, { exportar: true }, AGORA);
    const posicao = await posicaoDaEmpresa(E, { ...out, lado: "receber" }, ["receber", "pagar"], AGORA);
    expect([total.aberto, total.vencido]).toEqual([1000, 300]);
    expect([posicao.total.emAberto, posicao.total.vencido]).toEqual([1000, 300]);
  });

  it("juntada com outra de fora do período: cada uma com a parte dela, pelo saldo renegociado", async () => {
    const dez = await conta({ valor: 1000, valorRecebido: 700 });
    await db.contaReceberRecebimento.create({ data: { empresaId: E, contaReceberId: dez.id, valor: 700, data: dia("2026-12-11") } });
    const nov = await conta({ valor: 900, dataCompetencia: dia("2026-11-05") });
    await trocar([dez.id, nov.id], [["2027-01-20", 1200]]);
    expect(await venda(dez.id)).toEqual([1000, 700, 300, 0, "aberto"]);
    expect(await venda(nov.id, { de: "2026-11-01", ate: "2026-11-30" })).toEqual([900, 0, 900, 0, "aberto"]);
  });
});
