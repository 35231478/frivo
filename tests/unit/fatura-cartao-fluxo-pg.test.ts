/**
 * Respostas do Edione (padrão Conta Azul): a fatura fechada do cartão entra no fluxo previsto, no vencimento, sem contar
 * em dobro os lançamentos dela.
 *  - regra pura (lib/financeiro/extrato › linhasDeFaturas): o par da transferência prevista (sai da conta de pagamento,
 *    entra no cartão) pelo que falta pagar; fora dos totais de receita e despesa; nada pago a fazer, nada;
 *  - PostgreSQL real (extratoDaEmpresa, o mesmo do Fluxo de caixa e do painel): a fechada entra, a aberta não; com todas
 *    as contas o saldo previsto não muda (as compras já saíram do cartão); só a conta corrente, a fatura sai no
 *    vencimento; pagamento em parte entra só o que falta; outra empresa não entra.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/fatura-cartao-fluxo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { foraDosTotais, linhasDeFaturas, type FaturaPrevista } from "@/lib/financeiro/extrato";
import { transferenciaDaLinha } from "@/lib/financeiro/transferencias";
import { alvoDaLinha } from "@/lib/financeiro/extrato-acoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_fatura_fluxo_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2027-01-08T15:00:00Z");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);

const F: FaturaPrevista = {
  cartaoId: "cartao", cartaoNome: "Visa Empresa", contaPagamentoId: "cc", contaPagamentoNome: "Inter PJ",
  mes: "2027-01", rotulo: "jan/2027", vencimento: "2027-01-12", aPagar: 300.3,
};

describe("linhasDeFaturas (regra pura)", () => {
  it("o par da transferência prevista: sai da conta de pagamento e entra no cartão, no vencimento, pelo que falta", () => {
    const [s, e] = linhasDeFaturas([F], "2027-01-08");
    expect(s).toMatchObject({
      id: "fs-cartao-2027-01", origem: "TRANSFERENCIA", tipo: "SAIDA", dia: "2027-01-12", valor: 300.3, contaBancariaId: "cc",
      realizada: false, situacao: "EM_ABERTO", status: "FATURA", nome: "Visa Empresa", descricao: "Fatura jan/2027 — Visa Empresa",
      href: "/financeiro/contas-financeiras/cartao?aba=faturas&fatura=2027-01",
    });
    expect(e).toMatchObject({ id: "fe-cartao-2027-01", tipo: "ENTRADA", contaBancariaId: "cartao", valor: 300.3, nome: "Inter PJ" });
    // fora dos totais de receita e despesa (é transferência) e sem ações de linha (não é transferência gravada)
    expect(foraDosTotais(s) && foraDosTotais(e)).toBe(true);
    expect([transferenciaDaLinha(s.id), alvoDaLinha(s.id), alvoDaLinha(e.id)]).toEqual([null, null, null]);
  });

  it("vencida: situação Vencido; sem conta de pagamento: Em branco; nada a pagar: nada", () => {
    expect(linhasDeFaturas([F], "2027-01-13")[0].situacao).toBe("VENCIDO");
    const [s, e] = linhasDeFaturas([{ ...F, contaPagamentoId: null, contaPagamentoNome: null }], "2027-01-08");
    expect([s.contaBancariaId, e.nome]).toEqual([null, "(Em branco)"]);
    expect(linhasDeFaturas([{ ...F, aPagar: 0 }], "2027-01-08")).toEqual([]);
  });
});

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("a fatura fechada no fluxo previsto (PostgreSQL real)", () => {
  let prisma: any;
  let extratoDaEmpresa: typeof import("@/lib/financeiro/extrato-server").extratoDaEmpresa;
  const PERIODO = { de: "2027-01-01", ate: "2027-01-31" };
  const faturas = (linhas: { id: string }[]) => linhas.filter((l) => /^f[se]-/.test(l.id)).map((l: any) => [l.id, l.tipo, l.contaBancariaId, l.valor, l.dia]).sort((a, b) => String(b[0]).localeCompare(String(a[0])));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "cc", empresaId: "e1", nome: "Inter PJ", tipo: "CORRENTE", saldoInicial: 1000, saldoInicialEm: dia("2026-11-30") },
      { id: "cartao", empresaId: "e1", nome: "Visa Empresa", tipo: "CARTAO_CREDITO", contaPagamentoId: "cc", diaFechamento: 5, diaVencimento: 12, saldoInicial: 0, saldoInicialEm: dia("2026-11-30") },
      { id: "cc2", empresaId: "e2", nome: "Conta da outra", tipo: "CORRENTE", saldoInicial: 0, saldoInicialEm: dia("2026-11-30") },
      { id: "cartao2", empresaId: "e2", nome: "Cartão da outra", tipo: "CARTAO_CREDITO", contaPagamentoId: "cc2", diaFechamento: 5, diaVencimento: 12, saldoInicial: 0, saldoInicialEm: dia("2026-11-30") },
    ] });
    const compra = async (empresaId: string, id: string, valor: number, d: string, cartao: string) => {
      await prisma.contaPagar.create({ data: {
        id, empresaId, numero: id.toUpperCase(), fornecedor: "Posto Sol", descricao: `Compra ${id}`, valorTotal: valor, saldoRestante: 0,
        status: "PAGO_TOTAL", valorPago: valor, dataVencimento: dia(d),
      } });
      await prisma.pagamentoContaPagar.create({ data: { contaPagarId: id, valor, dataPagamento: dia(d), contaBancariaId: cartao } });
    };
    // jan/2027 (fechou 05/01, vence 12/01): 300,30. fev/2027 (aberta em 08/01): 50,00. A outra empresa: 999
    await compra("e1", "cp1", 100.1, "2026-12-20", "cartao");
    await compra("e1", "cp2", 200.2, "2027-01-04", "cartao");
    await compra("e1", "cp3", 50, "2027-01-06", "cartao");
    await compra("e2", "cpx", 999, "2027-01-04", "cartao2");
  }, 240_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a fechada entra no vencimento pelo que falta (a aberta não); outra empresa não entra", async () => {
    const x = await extratoDaEmpresa("e1", PERIODO, AGORA);
    expect(faturas(x.linhas)).toEqual([
      ["fs-cartao-2027-01", "SAIDA", "cc", 300.3, "2027-01-12"],
      ["fe-cartao-2027-01", "ENTRADA", "cartao", 300.3, "2027-01-12"],
    ]);
    expect(x.linhas.some((l) => l.id.includes("cartao2"))).toBe(false);
  });

  it("sem contar em dobro: com todas as contas o saldo do fim não muda; só a conta corrente, a fatura sai no vencimento", async () => {
    const todas = await extratoDaEmpresa("e1", PERIODO, AGORA);
    // Todas as contas: 1000 − as compras (já realizadas no cartão); o par da fatura se anula
    expect(todas.linhas[todas.linhas.length - 1].saldo).toBeCloseTo(1000 - 350.3, 2);
    // Receitas e despesas em aberto: a fatura não é despesa (as compras já são)
    expect(todas.totais.despesasEmAberto.v).toBe(0);
    const cc = await extratoDaEmpresa("e1", { ...PERIODO, contas: "cc" }, AGORA);
    const saida = cc.linhas.find((l) => l.id === "fs-cartao-2027-01")!;
    expect(saida.saldo).toBeCloseTo(1000 - 300.3, 2);
    expect(cc.linhas.some((l) => l.id === "fe-cartao-2027-01")).toBe(false);
  });

  it("pagamento em parte: entra só o que falta; paga, sai do previsto", async () => {
    const t = await prisma.transferenciaConta.create({ data: {
      empresaId: "e1", contaOrigemId: "cc", contaDestinoId: "cartao", valor: 100, data: dia("2027-01-07"), descricao: "Pagamento da fatura jan/2027 — Visa Empresa", faturaMes: "2027-01",
    } });
    expect(faturas((await extratoDaEmpresa("e1", PERIODO, AGORA)).linhas).map((l) => l[3])).toEqual([200.3, 200.3]);
    await prisma.transferenciaConta.update({ where: { id: t.id }, data: { valor: 300.3 } });
    expect(faturas((await extratoDaEmpresa("e1", PERIODO, AGORA)).linhas)).toEqual([]);
  });

  it("cartão inativo: a fatura não entra no previsto", async () => {
    await prisma.transferenciaConta.updateMany({ where: { empresaId: "e1" }, data: { valor: 100 } });
    await prisma.contaBancaria.update({ where: { id: "cartao" }, data: { ativo: false } });
    expect(faturas((await extratoDaEmpresa("e1", PERIODO, AGORA)).linhas)).toEqual([]);
    await prisma.contaBancaria.update({ where: { id: "cartao" }, data: { ativo: true } });
    expect(faturas((await extratoDaEmpresa("e1", PERIODO, AGORA)).linhas).map((l) => l[3])).toEqual([200.3, 200.3]);
  });
});
