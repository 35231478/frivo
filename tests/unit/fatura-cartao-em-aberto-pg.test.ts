/**
 * A compra lançada no cartão entra na fatura antes da baixa (padrão Conta Azul), num PostgreSQL real:
 *  - 6x: uma parcela em cada fatura, pelo vencimento; a futura não se paga antes de abrir;
 *  - "Pagar fatura" grava a transferência e dá a baixa nas compras em aberto dela, no centavo, também em parte;
 *  - baixa feita depois do fechamento não muda a compra de fatura;
 *  - o Fluxo mostra a fatura uma vez só; mês fechado ou erro na baixa não deixa nada pela metade.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { faturaDoLancamento, faturasDoCartao, MSG_PAGAR_FATURA, podePagarFatura } from "@/lib/financeiro/fatura-cartao";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = "fatura_em_aberto_teste";
const RAIZ = path.resolve(__dirname, "../..");
const D = { diaFechamento: 20, diaVencimento: 28 };
const dia = (s: string) => new Date(`${s}T00:00:00Z`);

describe("a fatura da compra lançada no cartão", () => {
  const f = (vencimento: string | null, competencia: string | null, baixa: string | null = null) => faturaDoLancamento({ vencimento, competencia, baixa }, D);
  it("o vencimento igual ao da fatura manda, com o dia da compra na linha", () => {
    expect(f("2026-11-28", "2026-10-21")).toEqual({ mes: "2026-11", dia: "2026-10-21" });
    // Baixada no dia do pagamento da fatura (28/11 já é o ciclo seguinte): continua na dela
    expect(f("2026-11-28", "2026-10-21", "2026-11-28")).toEqual({ mes: "2026-11", dia: "2026-10-21" });
  });
  it("nos outros, o vencimento ou a baixa, o que vier antes", () => {
    expect(f("2026-10-05", "2026-10-05")).toEqual({ mes: "2026-10", dia: "2026-10-05" });
    expect(f("2026-10-05", "2026-10-05", "2026-10-28")).toEqual({ mes: "2026-10", dia: "2026-10-05" });
    // A parcela paga adiantada conta no dia em que foi paga, como antes
    expect(f("2027-01-07", "2026-10-07", "2026-10-15")).toEqual({ mes: "2026-10", dia: "2026-10-15" });
    // Compra à vista no próprio dia 28: é o dia da compra, não a escolha da fatura
    expect(f("2026-10-28", "2026-10-28")).toEqual({ mes: "2026-11", dia: "2026-10-28" });
    expect(f(null, null)).toBeNull();
  });
  it("as faturas dos próximos meses ficam fora do limite e não se pagam", () => {
    const m = (i: number, mes: string) => ({ id: `m${i}`, origem: "PAGAMENTO", tipo: "SAIDA" as const, dia: "2026-10-05", valor: 10, descricao: "x", nome: "", numero: "", href: "", categoriaId: null, parcela: null, mesDaCompra: mes });
    const fs = faturasDoCartao([m(1, "2026-09"), m(2, "2026-10"), m(3, "2026-11"), m(4, "2026-12")], D, "2026-10-10", 2);
    expect(fs.map((x) => [x.mes, x.futura, podePagarFatura(x)])).toEqual([["2026-12", true, false], ["2026-11", true, false], ["2026-10", false, true], ["2026-09", false, true]].slice(0, 4));
  });
});

vi.setConfig({ testTimeout: 90_000 });
describe.skipIf(!URL_PG)("pagar a fatura com compras em aberto (PostgreSQL real)", () => {
  let prisma: any, s: typeof import("@/lib/financeiro/fatura-cartao-server"), extrato: typeof import("@/lib/financeiro/extrato-server").extratoDaEmpresa;
  const em = (d: string) => new Date(`${d}T15:00:00Z`);
  const fatura = async (mes: string, hoje: string) => { const r = await s.faturasDaConta("e1", "cartao", em(hoje)); return (r as any).faturas.find((f: any) => f.mes === mes); };
  const conta = (id: string) => prisma.contaPagar.findUnique({ where: { id }, include: { pagamentos: { where: { estornadoEm: null } } } });
  const aberta = (id: string, valor: number, compra: string, venc: string, extra = {}) => prisma.contaPagar.create({ data: {
    id, empresaId: "e1", numero: id.toUpperCase(), descricao: `Compra ${id}`, fornecedor: "Loja Sol", valorTotal: valor, saldoRestante: valor, status: "PENDENTE",
    contaBancariaId: "cartao", dataCompetencia: dia(compra), dataVencimento: dia(venc), ...extra,
  } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    s = await import("@/lib/financeiro/fatura-cartao-server");
    ({ extratoDaEmpresa: extrato } = await import("@/lib/financeiro/extrato-server"));
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    await prisma.contaBancaria.createMany({ data: [
      { id: "cc", empresaId: "e1", nome: "Itaú", tipo: "CORRENTE", saldoInicial: 1000, saldoInicialEm: dia("2026-10-01") },
      { id: "cartao", empresaId: "e1", nome: "Visa", tipo: "CARTAO_CREDITO", contaPagamentoId: "cc", ...D, saldoInicial: 0, saldoInicialEm: dia("2026-10-01") },
    ] });
    // Bomba em 6x (1.000,00), uma parcela por fatura; à vista em 21/10, depois do fechamento; ferramentas em 05/10 sem o vencimento da fatura
    for (let i = 0; i < 6; i++) await aberta(`p${i + 1}`, i ? 166.66 : 166.7, "2026-10-07", new Date(Date.UTC(2026, 9 + i, 28)).toISOString().slice(0, 10), { parcelaNumero: i + 1, parcelaTotal: 6 });
    await aberta("av", 199.99, "2026-10-21", "2026-11-28");
    await aberta("fe", 320.5, "2026-10-05", "2026-10-05");
    await aberta("ca", 999, "2026-10-05", "2026-10-28", { status: "CANCELADO", saldoRestante: 0 });
  }, 240_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("6x: uma parcela em cada fatura; a compra de antes do fechamento em out, a de depois em nov; a cancelada fora", async () => {
    const total = async (mes: string) => (await fatura(mes, "2026-10-22")).total;
    expect(await total("2026-10")).toBe(487.2); // 166,70 + 320,50
    expect(await total("2026-11")).toBe(366.65); // 166,66 + 199,99
    for (const mes of ["2026-12", "2027-01", "2027-02", "2027-03"]) expect(await total(mes)).toBe(166.66);
    const nov = await fatura("2026-11", "2026-10-22");
    expect(nov.lancamentos.map((l: any) => [l.numero, l.dia, l.parcela])).toEqual([["P2", "2026-10-07", "2/6"], ["AV", "2026-10-21", null]]);
    expect((await fatura("2026-12", "2026-10-22")).futura).toBe(true);
  });

  it("o Fluxo: a fatura fechada sai uma vez da conta corrente; com todas as contas, só as compras contam", async () => {
    const P = { de: "2026-10-01", ate: "2026-10-31" };
    const cc = await extrato("e1", { ...P, contas: "cc" }, em("2026-10-22"));
    expect(cc.linhas.at(-1)!.saldo).toBeCloseTo(1000 - 487.2, 2);
    const todas = await extrato("e1", P, em("2026-10-22"));
    expect(todas.totais.despesasEmAberto.v).toBeCloseTo(487.2, 2); // as compras, iguais à fatura
  });

  it("paga em parte: as compras da fatura ficam pagas no cartão, o que falta fica na fatura", async () => {
    const r = await s.pagarFatura("e1", "u1", "cartao", { mes: "2026-10", contaOrigemId: "cc", data: "2026-10-28", valor: 400 }, em("2026-10-28"), undefined, true);
    expect(r.ok).toBe(true);
    for (const [id, v] of [["p1", 166.7], ["fe", 320.5]] as const) {
      const c = await conta(id);
      expect([c.status, Number(c.saldoRestante), c.pagamentos.length]).toEqual(["PAGO_TOTAL", 0, 1]);
      expect(c.pagamentos[0]).toMatchObject({ contaBancariaId: "cartao", banco: "Visa", usuarioId: "u1", observacao: "Fatura out/2026" });
      expect(Number(c.pagamentos[0].valor)).toBe(v);
    }
    expect((await conta("p2")).status).toBe("PENDENTE");
    expect((await fatura("2026-10", "2026-10-28")).lancamentos.find((l: any) => l.numero === "P1").parcela).toBe("1/6");
    // A baixa de 28/10 já é do ciclo de nov, mas a compra continua em out
    expect(await fatura("2026-10", "2026-10-28")).toMatchObject({ total: 487.2, pago: 400, aPagar: 87.2, situacao: "PAGA_PARCIAL" });
    expect((await fatura("2026-11", "2026-10-28")).total).toBe(366.65);
    expect(await fatura("2026-11", "2026-11-20")).toMatchObject({ saldoAnterior: 87.2, total: 453.85, aPagar: 453.85 });
  });

  it("paga inteira a seguinte: o cartão fica zerado e a que não abriu não se paga", async () => {
    expect(await s.pagarFatura("e1", "u1", "cartao", { mes: "2027-01", contaOrigemId: "cc", data: "2026-11-28", valor: 10 }, em("2026-11-28"))).toMatchObject({ ok: false, erro: MSG_PAGAR_FATURA.futura });
    expect((await s.pagarFatura("e1", "u1", "cartao", { mes: "2026-11", contaOrigemId: "cc", data: "2026-11-28", valor: 453.85 }, em("2026-11-28"), undefined, true)).ok).toBe(true);
    expect(await fatura("2026-11", "2026-11-28")).toMatchObject({ aPagar: 0, situacao: "PAGA" });
    const { saldosDaEmpresa } = await import("@/lib/financeiro/movimentos-server");
    expect((await saldosDaEmpresa("e1", em("2026-11-28"))).porConta.get("cartao")).toBe(0);
  });

  it("a fatura que ninguém pagou vai junto quando a seguinte é paga", async () => {
    // Dez (166,66) fica sem pagar e passa para jan
    expect(await fatura("2027-01", "2027-01-21")).toMatchObject({ saldoAnterior: 166.66, aPagar: 333.32 });
    expect((await s.pagarFatura("e1", "u1", "cartao", { mes: "2027-01", contaOrigemId: "cc", data: "2027-01-28", valor: 333.32 }, em("2027-01-28"))).ok).toBe(true);
    expect([(await conta("p3")).status, (await conta("p4")).status, (await conta("p5")).status]).toEqual(["PAGO_TOTAL", "PAGO_TOTAL", "PENDENTE"]);
  });

  it("a baixa que não pode (mês fechado, conta travada) desfaz também a transferência", async () => {
    const pagar = await import("@/lib/financeiro/pagamento-pagar-server");
    const { ErroConta } = await import("@/lib/financeiro/erro-conta");
    const spy = vi.spyOn(pagar, "registrarPagamentoPagar").mockRejectedValueOnce(new ErroConta(409, "Mês fechado."));
    const antes = await prisma.transferenciaConta.count();
    expect(await s.pagarFatura("e1", "u1", "cartao", { mes: "2027-02", contaOrigemId: "cc", data: "2027-02-20", valor: 50 }, em("2027-02-20"))).toMatchObject({ ok: false, status: 409, erro: "Mês fechado." });
    expect(await prisma.transferenciaConta.count()).toBe(antes);
    spy.mockRestore();
  });
});
