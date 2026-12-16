/**
 * Fluxo e extrato, F1 (docs/fluxo-extrato/proposta.md, Parte 1), PostgreSQL real: o saldo das contas e o Realizado
 * saem da mesma busca e da mesma regra.
 *  - saldo da conta = saldo inicial + recebimentos (com juros e multa) desde a data; conta cancelada ou excluída fora;
 *    o que vem depois de hoje fora;
 *  - "Saldo das contas ativas" só soma as ativas; a inativa tem saldo mas fica fora do total;
 *  - pagamento (ainda sem conta: P0 do pagar) e recebida antiga vão para "(Em branco)"; o total soma os dois;
 *  - o que mudou nas contas e no "(Em branco)" no mês é exatamente o saldo do Realizado do mês;
 *  - outra empresa não entra.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/fluxo-extrato-f1-saldo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_f1_saldo_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-10T15:00:00Z");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("F1: saldo das contas e Realizado, uma regra só (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Hospital", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Outro cliente", cpfCnpj: "11222333000262" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "inter", empresaId: "e1", nome: "Inter PJ", saldoInicial: 1000, saldoInicialEm: dia("2026-11-30") },
      { id: "itau", empresaId: "e1", nome: "Itaú", saldoInicial: 200, saldoInicialEm: dia("2026-12-01"), ativo: false },
      { id: "outra", empresaId: "e2", nome: "Conta da outra", saldoInicial: 5000, saldoInicialEm: dia("2026-11-30") },
    ] });

    const cr = (id: string, empresaId: string, extra: Record<string, unknown> = {}) => prisma.contaReceber.create({ data: {
      id, empresaId, clienteId: empresaId === "e1" ? "c1" : "c2", numero: `CR-${id}`, descricao: "Manutenção", valor: 1000, status: "A_RECEBER", ...extra,
    } });
    const rec = (crId: string, empresaId: string, contaBancariaId: string, valor: number, d: string, extra: Record<string, unknown> = {}) =>
      prisma.contaReceberRecebimento.create({ data: { empresaId, contaReceberId: crId, contaBancariaId, valor, data: dia(d), ...extra } });

    await cr("ok", "e1");
    await rec("ok", "e1", "inter", 300, "2026-12-02", { jurosMulta: 10 });
    await rec("ok", "e1", "inter", 50, "2026-11-29"); // antes do saldo inicial: já está nele
    await rec("ok", "e1", "inter", 70, "2026-12-15"); // depois de hoje
    await cr("cancelada", "e1", { status: "CANCELADO" });
    await rec("cancelada", "e1", "inter", 500, "2026-12-02");
    await cr("excluida", "e1", { excluidaEm: dia("2026-12-05") });
    await rec("excluida", "e1", "inter", 400, "2026-12-02");
    await cr("itau", "e1");
    await rec("itau", "e1", "itau", 100, "2026-12-04");
    // Recebida antiga, sem recebimento gravado: não diz em que conta caiu
    await cr("antiga", "e1", { status: "RECEBIDO", valor: 250, dataRecebimento: dia("2026-12-03") });

    const cp = (id: string, empresaId: string, status = "PAGO_TOTAL") => prisma.contaPagar.create({ data: {
      id, empresaId, numero: `CP-${id}`, fornecedor: "Refrigeração Polar", descricao: "Gás", valorTotal: 120, saldoRestante: 0, status,
    } });
    await cp("gas", "e1");
    await prisma.pagamentoContaPagar.create({ data: { contaPagarId: "gas", valor: 120, dataPagamento: dia("2026-12-05") } });
    await cp("cancelada-p", "e1", "CANCELADO");
    await prisma.pagamentoContaPagar.create({ data: { contaPagarId: "cancelada-p", valor: 999, dataPagamento: dia("2026-12-05") } });

    // A outra empresa: nada disso pode aparecer na e1
    await cr("da-outra", "e2");
    await rec("da-outra", "e2", "outra", 7777, "2026-12-02");
    await cp("da-outra-p", "e2");
    await prisma.pagamentoContaPagar.create({ data: { contaPagarId: "da-outra-p", valor: 3333, dataPagamento: dia("2026-12-05") } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("saldo de hoje de cada conta, o \"(Em branco)\" e os totais", async () => {
    const { saldosDaEmpresa } = await import("@/lib/financeiro/movimentos-server");
    const s = await saldosDaEmpresa("e1", AGORA);
    expect([s.porConta.get("inter"), s.porConta.get("itau"), s.porConta.has("outra")]).toEqual([1310, 300, false]);
    expect([s.ativas, s.emBranco, s.total]).toEqual([1310, 130, 1440]);
    const o = await saldosDaEmpresa("e2", AGORA);
    expect([o.ativas, o.emBranco, o.total]).toEqual([12777, -3333, 9444]);
  });

  it("o que mudou no mês nas contas e no \"(Em branco)\" é o saldo dos movimentos realizados do mês", async () => {
    const { saldosDaEmpresa, fontesDoRealizado } = await import("@/lib/financeiro/movimentos-server");
    const { movimentosRealizados } = await import("@/lib/financeiro/movimentos");
    const { lerPeriodo } = await import("@/lib/periodo");
    const periodo = lerPeriodo({ mes: "2026-12" }, AGORA);
    const movimentos = movimentosRealizados(await fontesDoRealizado("e1", periodo), periodo.dias);
    // até hoje: o recebimento de 15/12 é do mês, mas ainda não aconteceu
    const ateHoje = movimentos.filter((m) => m.dia <= "2026-12-10");
    const s = await saldosDaEmpresa("e1", AGORA);
    const mudou = (s.porConta.get("inter")! - 1000) + (s.porConta.get("itau")! - 200) + s.emBranco;
    const saldoRealizado = ateHoje.reduce((t, m) => t + (m.tipo === "ENTRADA" ? m.valor : -m.valor), 0);
    expect(Math.round(mudou * 100)).toBe(Math.round(saldoRealizado * 100));
    expect(ateHoje.map((m) => [m.numero, m.tipo, m.valor, m.contaBancariaId])).toEqual([
      ["CR-ok", "ENTRADA", 310, "inter"], ["CR-antiga", "ENTRADA", 250, null], ["CR-itau", "ENTRADA", 100, "itau"], ["CP-gas", "SAIDA", 120, null],
    ]);
  });
});
