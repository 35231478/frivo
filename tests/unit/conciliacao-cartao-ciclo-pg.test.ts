/**
 * O extrato do cartão encontra a compra pelo dia dela e pelo ciclo da fatura (o vencimento e o pagamento da fatura são
 * semanas depois), em PostgreSQL real. Na conta corrente, nada muda: só a data do lançamento, até 5 dias.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { combina, diasDoPar, type PreferenciasConciliacao } from "@/lib/financeiro/conciliacao";
import { grauDoPar } from "@/lib/financeiro/conciliacao-selecao";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = "conciliacao_cartao_teste";
const RAIZ = path.resolve(__dirname, "../..");
const dia = (s: string) => new Date(`${s}T00:00:00Z`);
const TODAS = { exata: true, aproximada: true } as PreferenciasConciliacao, EXATA = { exata: true, aproximada: false } as PreferenciasConciliacao;

describe("a linha do banco e a compra no cartão", () => {
  // O nome na linha do banco é o do fornecedor (#2211: com o nome de outra pessoa, a mesma data também fica "Quase lá")
  const c = { tipo: "SAIDA" as const, origem: "PAGAR_ABERTA" as const, nome: "Loja de Peças Fictícia", descricao: "Peças", valor: 199.99, dia: "2026-11-28", compra: "2026-10-21", ciclo: { de: "2026-10-20", ate: "2026-11-19" } };
  const linha = (d: string) => ({ dia: d, valor: -199.99, descricao: "LOJA DE PECAS FICTICIA" });
  it("no dia da compra é exata; no resto do ciclo, aproximada; fora dele, não serve", () => {
    expect([combina(linha("2026-10-21"), c, EXATA), grauDoPar(linha("2026-10-21"), c)]).toEqual([true, "ENCONTRAMOS"]);
    expect([combina(linha("2026-11-10"), c, TODAS), combina(linha("2026-11-10"), c, EXATA), diasDoPar(linha("2026-11-10"), c), grauDoPar(linha("2026-11-10"), c)]).toEqual([true, false, 5, "QUASE_LA"]);
    expect(combina(linha("2026-10-10"), c, TODAS)).toBe(false);
  });
  it("sem ciclo (conta corrente), só a data do lançamento", () => {
    const cc = { tipo: "SAIDA" as const, valor: 199.99, dia: "2026-11-28" };
    expect([combina(linha("2026-11-24"), cc, TODAS), combina(linha("2026-11-10"), cc, TODAS)]).toEqual([true, false]);
  });
});

vi.setConfig({ testTimeout: 90_000 });
describe.skipIf(!URL_PG)("extrato do cartão (PostgreSQL real)", () => {
  let prisma: any, srv: typeof import("@/lib/financeiro/conciliacao-server");
  const AGORA = new Date("2026-11-22T15:00:00Z");
  const pares = async (conta: string, de: string, ate: string) => Object.fromEntries((await srv.conciliacaoDaConta("e1", conta, { de, ate })).pares.map((p) => [p.linha.id, p.par?.chave ?? null]));
  const compra = (id: string, valor: number, comp: string, venc: string, o = {}) => prisma.contaPagar.create({ data: {
    id, empresaId: "e1", numero: id, descricao: id, fornecedor: "Loja Sol", valorTotal: valor, saldoRestante: valor, status: "PENDENTE", contaBancariaId: "cartao", dataCompetencia: dia(comp), dataVencimento: dia(venc), ...o } });
  const linha = (id: string, conta: string, d: string, valor: number) => prisma.extratoItem.create({ data: { id, empresaId: "e1", contaBancariaId: conta, importacaoId: `i-${conta}`, idBanco: id, data: dia(d), valor, descricao: "COMPRA" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/financeiro/conciliacao-server");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    await prisma.contaBancaria.createMany({ data: [
      { id: "cc", empresaId: "e1", nome: "Itaú", tipo: "CORRENTE", saldoInicial: 0, saldoInicialEm: dia("2026-10-01") },
      { id: "cartao", empresaId: "e1", nome: "Visa", tipo: "CARTAO_CREDITO", diaFechamento: 20, diaVencimento: 28, saldoInicial: 0, saldoInicialEm: dia("2026-10-01") },
    ] });
    for (const c of ["cc", "cartao"]) await prisma.extratoImportacao.create({ data: { id: `i-${c}`, empresaId: "e1", contaBancariaId: c, arquivoNome: "x.ofx" } });
    await compra("av", 199.99, "2026-10-21", "2026-11-28");
    await compra("p2", 100, "2026-10-07", "2026-11-28");
    await compra("p3", 100, "2026-10-07", "2026-12-28");
    // Baixada junto com a fatura, em 28/10
    await compra("fe", 320.5, "2026-10-05", "2026-10-28", { status: "PAGO_TOTAL", saldoRestante: 0, pagamentos: { create: { id: "pg", valor: 320.5, dataPagamento: dia("2026-10-28"), contaBancariaId: "cartao" } } });
    await compra("cc1", 50, "2026-10-21", "2026-11-28", { contaBancariaId: "cc" });
    await linha("L-av", "cartao", "2026-10-21", -199.99);
    await linha("L-p", "cartao", "2026-11-07", -100);
    await linha("L-fe", "cartao", "2026-10-05", -320.5);
    await linha("L-cc", "cc", "2026-10-21", -50);
  }, 240_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a compra em aberto, a parcela da fatura do mês e a já paga com a fatura são encontradas; a conta corrente segue pela data", async () => {
    expect(await pares("cartao", "2026-10-01", "2026-10-31")).toEqual({ "L-av": "cp:av", "L-fe": "p:pg" });
    expect(await pares("cartao", "2026-11-01", "2026-11-30")).toEqual({ "L-p": "cp:p2" });
    expect(await pares("cc", "2026-10-01", "2026-10-31")).toEqual({ "L-cc": null });
  });

  it("conciliar dá a baixa no dia do banco e a compra continua na fatura dela", async () => {
    expect((await srv.conciliar({ empresaId: "e1", usuarioId: "u1", itemId: "L-av", chave: "cp:av" }, AGORA)).ok).toBe(true);
    const { faturasDaConta } = await import("@/lib/financeiro/fatura-cartao-server");
    const f = await faturasDaConta("e1", "cartao", AGORA) as any;
    expect(f.faturas.map((x: any) => [x.mes, x.total])).toEqual([["2026-12", 100], ["2026-11", 299.99 + 320.5], ["2026-10", 320.5]]);
  });
});
