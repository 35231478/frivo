/**
 * Caçada, 29ª volta: o dinheiro da conta renegociada na origem dela (obra, fatura, contrato, comissão da mensalidade) e
 * a cobrança do mês no painel Faturamento de contratos. Renegocia e recebe pelos caminhos de verdade, em PostgreSQL.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { bancoDeTeste, URL_PG } from "../util/modulos-pg";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
const banco = bancoDeTeste("teste_rec_reneg");
const E = "rr-e", dia = (d: string) => new Date(`${d}T00:00:00.000Z`);

describe.skipIf(!URL_PG)("recebido da conta renegociada", () => {
  let db: any, n = 0;
  let reneg: typeof import("@/lib/financeiro/renegociacao-server");
  let baixa: typeof import("@/lib/financeiro/parcelas-server");
  let pela: typeof import("@/lib/financeiro/recebido-renegociado-server");
  const conta = (valor: number, extra: object = {}) => db.contaReceber.create({ data: { empresaId: E, clienteId: "rr-c", numero: `CR-R${++n}`, descricao: "Cobrança (fictícia)", valor, status: "A_RECEBER", dataVencimento: dia("2026-12-10"), dataCompetencia: dia("2026-12-10"), ...extra } });
  const renegociar = (contaIds: string[], valores: number[], extra: object = {}) => db.$transaction((tx: any) => reneg.renegociar(tx, {
    empresaId: E, contaIds, plano: valores.map((valor, i) => ({ vencimento: `2099-0${i + 1}-10`, valor })) as any, ...extra,
  }), { timeout: 30_000 });
  const receber = (contaId: string, valor: number) => db.$transaction((tx: any) => baixa.registrarRecebimento(tx, { empresaId: E, contaId, valor, data: new Date(), origem: "MANUAL" } as any), { timeout: 30_000 });
  const da = async (id: string) => { const r = (await pela.recebidoPelaRenegociacao(db, E, [{ id, status: "RENEGOCIADO" }])).get(id)!; return [r.recebido, r.aberto]; };
  const obra = async (id: string) => {
    await db.projeto.create({ data: { id, empresaId: E, numero: id.toUpperCase(), titulo: "Obra (fictícia)", clienteId: "rr-c", planoRecebimento: "MEDICAO", situacao: "EM_EXECUCAO" } });
    await db.projetoMedicao.create({ data: { id: `${id}-m`, empresaId: E, projetoId: id, numero: 1, periodoInicio: dia("2026-11-01"), periodoFim: dia("2026-11-30"), base: "ETAPAS", tokenPublico: `tk-${id}`, situacao: "FATURADA", valorBruto: 1000, valorLiquido: 1000 } });
    return conta(1000, { projetoId: id, projetoMedicaoId: `${id}-m` });
  };
  const contrato = (id: string, valorMensal = 500, extra: object = {}) => db.contrato.create({ data: { id, empresaId: E, clienteId: "rr-c", numero: id.toUpperCase(), tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal, diaVencimento: 10, dataInicio: new Date("2026-01-01T12:00:00Z"), ...extra } });

  beforeAll(async () => {
    db = await banco.subir();
    reneg = await import("@/lib/financeiro/renegociacao-server");
    baixa = await import("@/lib/financeiro/parcelas-server");
    pela = await import("@/lib/financeiro/recebido-renegociado-server");
    await db.empresa.create({ data: { id: E, nome: "Clima (fictícia)", cnpj: "12.345.678/0001-90", email: "e@ficticio.test" } });
    await db.cliente.create({ data: { id: "rr-c", empresaId: E, nome: "Cliente (fictício)" } });
  }, 180_000);
  afterAll(() => banco.descer());

  it("a regra: à vista, em parcelas, com juros, com desconto, várias juntas e renegociada de novo", async () => {
    const a = await conta(1000), ra = await renegociar([a.id], [1000]);
    expect(await da(a.id)).toEqual([0, 1000]);
    await receber(ra.id, 400);
    expect(await da(a.id)).toEqual([400, 600]);

    // Em parcelas, com juros: os juros não são da origem
    const b = await conta(1000), rb = await renegociar([b.id], [550, 550], { juros: 100 });
    await receber(rb.parcelas[0].id, 550);
    expect(await da(b.id)).toEqual([550, 450]);
    await receber(rb.parcelas[1].id, 550);
    expect(await da(b.id)).toEqual([1000, 0]);

    const d = await conta(1000), rd = await renegociar([d.id], [900], { desconto: 100 });
    expect(await da(d.id)).toEqual([0, 900]);
    await receber(rd.id, 900);
    expect(await da(d.id)).toEqual([900, 0]);

    // Duas juntas, uma com parte já recebida: na proporção do saldo de cada uma (300 e 100)
    const x = await conta(500), y = await conta(100);
    await receber(x.id, 200);
    const rx = await renegociar([x.id, y.id], [400]);
    await receber(rx.id, 200);
    expect([await da(x.id), await da(y.id)]).toEqual([[150, 150], [50, 50]]);
    // O que sobrou, renegociado de novo
    const rx2 = await renegociar([rx.id], [200]);
    await receber(rx2.id, 100);
    expect([await da(x.id), await da(y.id)]).toEqual([[225, 75], [75, 25]]);
    // Outra empresa não lê
    expect((await pela.recebidoPelaRenegociacao(db, "outra", [{ id: x.id, status: "RENEGOCIADO" }])).size).toBe(0);
  });

  it("obra: o Recebido e o da medição seguem a conta renegociada, também a parcela de uma conta parcelada", async () => {
    const fin = await import("@/lib/projetos/medicao-financeiro-server");
    const ler = async (id: string) => [(await fin.financeiroDasObras(E, [id])).get(id)!.recebido, (await fin.contasDasMedicoes(E, [`${id}-m`])).get(`${id}-m`)![0].recebido];
    const a = await obra("rr-o1"), ra = await renegociar([a.id], [1000]);
    expect(await ler("rr-o1")).toEqual([0, 0]);
    await receber(ra.id, 400);
    expect(await ler("rr-o1")).toEqual([400, 400]);
    // O relatório da obra: segue a renegociação, e só o que entrou no período pedido
    const { carregarRelatorio } = await import("@/lib/projetos/relatorio-server");
    await db.projeto.update({ where: { id: "rr-o1" }, data: { relatorioFinanceiro: true } });
    const recebido = async (de: string | null, ate: string | null) => (await carregarRelatorio({ empresaId: E, projetoId: "rr-o1" }, null, { de, ate }))!.financeiro!.recebido;
    expect([await recebido(null, null), await recebido("2020-01-01", "2020-01-31"), await recebido("2020-01-01", null)]).toEqual([400, 0, 400]);

    const b = await obra("rr-o2");
    const ps = await db.$transaction((tx: any) => baixa.parcelarConta(tx, { empresaId: E, contaId: b.id, parcelas: [{ vencimento: "2099-01-10", valor: 600 }, { vencimento: "2099-02-10", valor: 400 }] } as any), { timeout: 30_000 });
    await receber(ps[0].id, 100);
    const rb = await renegociar([ps[0].id], [500]);
    await receber(rb.id, 500);
    expect(await ler("rr-o2")).toEqual([600, 600]);
  });

  it("contrato: o Histórico por ano fecha (total = recebido + a receber) e a comissão da mensalidade vê o dinheiro", async () => {
    const { cobrancasDoContrato } = await import("@/lib/financeiro/conta-receber-server");
    const { mensalidadeDoContrato } = await import("@/lib/comissoes/contrato-server");
    const ct = await contrato("rr-k1");
    const a = await conta(500, { contratoId: ct.id, refAno: 2026, refMes: 11 });
    await conta(500, { contratoId: ct.id, refAno: 2026, refMes: 12 });
    const ra = await renegociar([a.id], [500]);
    await receber(ra.id, 200);
    expect((await cobrancasDoContrato(E, ct.id)).porAno).toEqual([{ ano: 2026, cobrancas: 2, valor: 1000, recebido: 200, aReceber: 800 }]);
    const m = await mensalidadeDoContrato(db, E, ct, "2026-11");
    expect([m.valor, m.recebido, m.entradas.length]).toEqual([500, 200, 1]);

    // A mensalidade parcelada, sem fatura: o dinheiro entra nas parcelas
    const p = await conta(500, { contratoId: ct.id, refAno: 2026, refMes: 10 });
    const ps = await db.$transaction((tx: any) => baixa.parcelarConta(tx, { empresaId: E, contaId: p.id, parcelas: [{ vencimento: "2099-01-10", valor: 250 }, { vencimento: "2099-02-10", valor: 250 }] } as any), { timeout: 30_000 });
    await receber(ps[0].id, 250);
    expect((await mensalidadeDoContrato(db, E, ct, "2026-10")).recebido).toBe(250);
  });

  it("Faturamento de contratos: a cobrança é a do mês, e não o valor de hoje do contrato", async () => {
    const { painelFaturamentoContratos } = await import("@/lib/faturamento/painel-contratos-server");
    const { detalheSoEstaParcela } = await import("@/lib/contratos/valor-contrato");
    // Reajustado para 600 a partir de janeiro; dezembro ainda cobra 500
    for (const [id, faturamentoAutomatico] of [["rr-a", true], ["rr-m", false]] as const) {
      const c = await contrato(id, 600, { faturamentoAutomatico });
      await conta(500, { contratoId: c.id, refAno: 2026, refMes: 12, status: "PREVISTO" });
      await conta(600, { contratoId: c.id, refAno: 2027, refMes: 1, status: "PREVISTO" });
    }
    // Combinado 450 só nesta parcela, já cobrada
    const c = await contrato("rr-p", 600, { faturamentoAutomatico: true });
    const cob = await conta(450, { contratoId: c.id, refAno: 2026, refMes: 12 });
    await db.contaReceberEvento.create({ data: { empresaId: E, contaReceberId: cob.id, tipo: "EDITADA", detalhe: detalheSoEstaParcela("RR-P", 600, 450) } });
    const de = async (ano: number, mes: number) => {
      const p = await painelFaturamentoContratos(E, ano, mes);
      return { auto: Object.fromEntries(p.linhas.map((l) => [l.contratoId, l.valor])), manual: p.manuais.find((m) => m.contratoId === "rr-m")!.valor, total: p.resumo.contratos.v };
    };
    expect(await de(2026, 12)).toEqual({ auto: { "rr-a": 500, "rr-p": 450 }, manual: 500, total: 950 });
    expect(await de(2027, 1)).toEqual({ auto: { "rr-a": 600, "rr-p": 600 }, manual: 600, total: 1200 });
    // O anual conta na quantidade; o valor dele só soma no mês em que cobra
    const anual = await contrato("rr-anual", 12000, { faturamentoAutomatico: true, periodicidade: "ANUAL" });
    const inicio = anual.dataInicio as Date;
    const outro = (inicio.getUTCMonth() + 1) % 12 + 1;
    const cobrado = (await painelFaturamentoContratos(E, inicio.getUTCFullYear() + 1, inicio.getUTCMonth() + 1)).resumo.contratos;
    const fora = (await painelFaturamentoContratos(E, inicio.getUTCFullYear() + (outro === 1 ? 2 : 1), outro)).resumo.contratos;
    expect([cobrado, fora]).toEqual([{ q: 3, v: 13200 }, { q: 3, v: 1200 }]);
  });
});
