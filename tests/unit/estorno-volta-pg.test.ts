/**
 * Caçada, 36ª volta: receber e estornar deixa a conta, a fatura e a medição da obra como estavam. Recebe, renegocia e
 * estorna pelos caminhos de verdade, em PostgreSQL.
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { bancoDeTeste, URL_PG } from "../util/modulos-pg";

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => null) }));
const banco = bancoDeTeste("teste_estorno_volta");
const E = "ev-e", dia = (d: string) => new Date(`${d}T00:00:00.000Z`);

describe.skipIf(!URL_PG)("receber e estornar", () => {
  let db: any, n = 0;
  let baixa: typeof import("@/lib/financeiro/parcelas-server");
  let volta: typeof import("@/lib/financeiro/perda-estorno-server");
  let reneg: typeof import("@/lib/financeiro/renegociacao-server");
  const conta = (extra: object = {}) => db.contaReceber.create({ data: { empresaId: E, clienteId: "ev-c", numero: `CR-V${++n}`, descricao: "Cobrança (fictícia)", valor: 1000, status: "PREVISTO", dataVencimento: dia("2026-12-10"), ...extra } });
  const fatura = async (id: string, extra: object = {}) => {
    await db.medicao.create({ data: { id, empresaId: E, clienteId: "ev-c", numero: id.toUpperCase(), tokenPublico: `tk-${id}`, status: "PC_RECEBIDO", valorTotal: 1000, valorLiquido: 1000, ...extra } });
    return conta({ medicaoId: id });
  };
  const receber = (contaId: string, valor = 1000) => db.$transaction((tx: any) => baixa.registrarRecebimento(tx, { empresaId: E, contaId, valor, data: dia("2026-12-20"), origem: "MANUAL" } as any), { timeout: 30_000 });
  const estornar = (contaId: string, recebimentoId: string) => db.$transaction((tx: any) => volta.estornarRecebimento(tx, { empresaId: E, contaId, recebimentoId, motivo: "Lançado por engano" }), { timeout: 30_000 });
  const vaiEVolta = async (contaId: string) => estornar(contaId, (await receber(contaId)).recebimentoId);
  const situacao = async (id: string) => (await db.contaReceber.findUnique({ where: { id } })).status;
  const passo = async (id: string) => (await db.medicao.findUnique({ where: { id } })).status;

  beforeAll(async () => {
    db = await banco.subir();
    baixa = await import("@/lib/financeiro/parcelas-server");
    volta = await import("@/lib/financeiro/perda-estorno-server");
    reneg = await import("@/lib/financeiro/renegociacao-server");
    await db.empresa.create({ data: { id: E, nome: "Clima (fictícia)", cnpj: "12.345.678/0001-90", email: "e@ficticio.test" } });
    await db.cliente.create({ data: { id: "ev-c", empresaId: E, nome: "Cliente (fictício)" } });
    await db.cliente.create({ data: { id: "ev-pc", empresaId: E, nome: "Cliente com pedido (fictício)", exigePcAntesNf: true } });
  }, 180_000);
  afterAll(() => banco.descer());

  it("fatura sem nota: volta ao passo de emitir a nota, e a conta volta a prevista", async () => {
    const c = await fatura("ev-m1");
    await receber(c.id);
    expect([await passo("ev-m1"), await situacao(c.id)]).toEqual(["PAGO", "RECEBIDO"]);
    const r = await db.contaReceberRecebimento.findFirst({ where: { contaReceberId: c.id } });
    expect(await estornar(c.id, r.id)).toMatchObject({ valor: 1000, saldo: 1000, medicaoReaberta: true });
    expect([await passo("ev-m1"), await situacao(c.id)]).toEqual(["PC_RECEBIDO", "PREVISTO"]);
  });

  it("fatura do cliente que exige pedido: sem o pedido volta a esperar por ele; com o pedido, segue para a nota", async () => {
    const a = await fatura("ev-m2", { clienteId: "ev-pc", status: "AGUARDANDO_PC" }), b = await fatura("ev-m3", { clienteId: "ev-pc", pcNumero: "4500" });
    await vaiEVolta(a.id); await vaiEVolta(b.id);
    expect([await passo("ev-m2"), await passo("ev-m3")]).toEqual(["AGUARDANDO_PC", "PC_RECEBIDO"]);
  });

  it("fatura com nota, e com boleto: a conta volta a receber", async () => {
    const a = await fatura("ev-m4", { status: "NF_EMITIDA", nfNumero: "10" }), b = await fatura("ev-m5", { status: "BOLETO_GERADO", nfNumero: "11", boletoUrl: "https://exemplo.test/b" });
    await vaiEVolta(a.id); await vaiEVolta(b.id);
    expect([await passo("ev-m4"), await situacao(a.id), await passo("ev-m5"), await situacao(b.id)]).toEqual(["NF_EMITIDA", "A_RECEBER", "BOLETO_GERADO", "A_RECEBER"]);
  });

  it("mensalidade do contrato recebida e estornada: o mês volta a poder ser faturado", async () => {
    const { contaLancadaDoContrato, contratosJaCobrados } = await import("@/lib/faturamento/medicao-contrato-server");
    await db.contrato.create({ data: { id: "ev-k", empresaId: E, clienteId: "ev-c", numero: "CT-EV", tipo: "MANUTENCAO_PREVENTIVA", status: "ATIVO", valorMensal: 1000, diaVencimento: 10, dataInicio: dia("2026-01-01") } });
    const c = await conta({ contratoId: "ev-k", refAno: 2026, refMes: 12 });
    const r = await receber(c.id);
    expect((await contaLancadaDoContrato(db, "ev-k", 2026, 12))?.id).toBe(c.id);
    await estornar(c.id, r.recebimentoId);
    expect([await situacao(c.id), await contaLancadaDoContrato(db, "ev-k", 2026, 12), (await contratosJaCobrados(db, ["ev-k"], 2026, 12)).size]).toEqual(["PREVISTO", null, 0]);
  });

  it("parcela: segue a origem do lançamento; a receita lançada à mão volta a receber", async () => {
    const parcelar = (contaId: string) => db.$transaction((tx: any) => baixa.parcelarConta(tx, { empresaId: E, contaId, parcelas: [{ vencimento: "2099-01-10", valor: 400 }, { vencimento: "2099-02-10", valor: 600 }] } as any), { timeout: 30_000 });
    const f = await fatura("ev-m6"), ps: any = await parcelar(f.id);
    const lista = ps.criadas ?? ps.parcelas ?? ps;
    const r1 = await receber(lista[0].id, 400), r2 = await receber(lista[1].id, 600);
    expect(await passo("ev-m6")).toBe("PAGO");
    await estornar(lista[1].id, r2.recebimentoId);
    expect([await passo("ev-m6"), await situacao(lista[0].id), await situacao(lista[1].id)]).toEqual(["PC_RECEBIDO", "RECEBIDO", "PREVISTO"]);
    await estornar(lista[0].id, r1.recebimentoId);
    const avulsa = await conta({ status: "A_RECEBER" });
    await vaiEVolta(avulsa.id);
    expect(await situacao(avulsa.id)).toBe("A_RECEBER");
  });

  it("renegociação paga e estornada: a fatura e a medição da obra renegociadas deixam de estar pagas", async () => {
    const f = await fatura("ev-m7", { status: "NF_EMITIDA", nfNumero: "12" });
    await db.contaReceber.update({ where: { id: f.id }, data: { status: "A_RECEBER" } });
    await db.projeto.create({ data: { id: "ev-o", empresaId: E, numero: "OB-EV", titulo: "Obra (fictícia)", clienteId: "ev-c", planoRecebimento: "MEDICAO", situacao: "EM_EXECUCAO" } });
    await db.projetoMedicao.create({ data: { id: "ev-om", empresaId: E, projetoId: "ev-o", numero: 1, periodoInicio: dia("2026-11-01"), periodoFim: dia("2026-11-30"), base: "ETAPAS", tokenPublico: "tk-ev-om", situacao: "FATURADA", valorBruto: 1000, valorLiquido: 1000 } });
    const o = await conta({ status: "A_RECEBER", projetoId: "ev-o", projetoMedicaoId: "ev-om" });
    const renegociar = (contaIds: string[], valor: number) => db.$transaction((tx: any) => reneg.renegociar(tx, { empresaId: E, contaIds, plano: [{ vencimento: "2099-01-10", valor }] as any }), { timeout: 30_000 });
    const obra = async () => (await db.projetoMedicao.findUnique({ where: { id: "ev-om" } })).situacao;
    // Renegociada duas vezes: a volta segue a cadeia inteira
    const r1 = await renegociar([f.id, o.id], 2000), r2 = await renegociar([r1.id], 2000);
    const rec = await receber(r2.id, 2000);
    expect([await passo("ev-m7"), await obra()]).toEqual(["PAGO", "RECEBIDA"]);
    await estornar(r2.id, rec.recebimentoId);
    expect([await passo("ev-m7"), await obra(), await situacao(r2.id)]).toEqual(["NF_EMITIDA", "FATURADA", "A_RECEBER"]);
    expect(await db.projetoMedicaoEvento.count({ where: { medicaoId: "ev-om", acao: "Estorno" } })).toBe(1);
  });

  it("o SQL opcional solta o que um estorno antigo prendeu, e só isso", async () => {
    const presa = (id: string, extra: object = {}) => fatura(id, { status: "APROVADA", ...extra });
    const a = await presa("ev-s1"), b = await presa("ev-s2", { clienteId: "ev-pc" }), nota = await presa("ev-s3", { nfNumero: "20" });
    await db.contaReceber.updateMany({ where: { id: { in: [a.id, b.id, nota.id] } }, data: { status: "A_RECEBER" } });
    const mes = (refMes: number) => conta({ status: "A_RECEBER", contratoId: "ev-k", refAno: 2027, refMes });
    const estornada = await mes(1), semEstorno = await mes(2);
    await db.contaReceberRecebimento.create({ data: { empresaId: E, contaReceberId: estornada.id, valor: 1000, data: dia("2026-12-20"), origem: "MANUAL", estornadoEm: new Date(), motivoEstorno: "Lançado por engano" } });
    const sql = readFileSync("prisma/sql/2027-07-14_estorno_reabertura_preencher.sql", "utf8").replace(/--.*$/gm, "");
    for (let vez = 0; vez < 2; vez++) for (const c of sql.split(";").map((x) => x.trim()).filter((x) => x && !/^(BEGIN|COMMIT)$/.test(x))) await db.$executeRawUnsafe(c);
    expect([await passo("ev-s1"), await passo("ev-s2"), await passo("ev-s3")]).toEqual(["PC_RECEBIDO", "AGUARDANDO_PC", "APROVADA"]);
    expect(await Promise.all([a, b, nota, estornada, semEstorno].map((c) => situacao(c.id)))).toEqual(["PREVISTO", "PREVISTO", "A_RECEBER", "PREVISTO", "A_RECEBER"]);
  });
});
