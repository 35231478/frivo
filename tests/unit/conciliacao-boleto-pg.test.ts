/**
 * Aviso do boleto ao conciliar (PostgreSQL real): os candidatos da conciliação dizem quando a conta a receber do par
 * ainda tem boleto valendo no banco (boletoStatus EMITIDO), na conta em aberto ("cr:") e no recebimento já lançado
 * ("r:"). Boleto cancelado, vencido ou pago não avisa; a outra empresa não aparece; nada muda no boleto.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_conc_boleto_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("aviso do boleto ao conciliar (PostgreSQL real)", () => {
  let prisma: any;
  let srv: typeof import("@/lib/financeiro/conciliacao-server");
  let recBoleto = "";
  let recSem = "";

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=4`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    srv = await import("@/lib/financeiro/conciliacao-server");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    await prisma.contaBancaria.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Inter", tipo: "CORRENTE", saldoInicial: 0, saldoInicialEm: dia("2026-11-30") },
      { id: "c9", empresaId: "e2", nome: "Da outra", tipo: "CORRENTE" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "cli1", empresaId: "e1", nome: "Maria", cpfCnpj: "11122233344" },
      { id: "cli9", empresaId: "e2", nome: "Cliente da outra", cpfCnpj: "55566677788" },
    ] });
    const conta = (id: string, boletoStatus: string | null, extra: object = {}) => ({
      id, empresaId: "e1", clienteId: "cli1", numero: id.toUpperCase(), descricao: `Manutenção ${id}`, valor: 300, status: "A_RECEBER",
      dataVencimento: dia("2026-12-10"), contaBancariaId: "c1",
      ...(boletoStatus && { boletoStatus, boletoId: `nosso-${id}`, boletoBanco: "INTER" }), ...extra,
    });
    await prisma.contaReceber.createMany({ data: [
      conta("crEmitido", "EMITIDO"), conta("crCancelado", "CANCELADO"), conta("crVencido", "VENCIDO"), conta("crSem", null),
      conta("crRecebida", "EMITIDO", { dataVencimento: dia("2026-12-05") }), conta("crRecebidaSem", null, { dataVencimento: dia("2026-12-05") }),
      { ...conta("cr9", "EMITIDO"), empresaId: "e2", clienteId: "cli9", contaBancariaId: "c9" },
    ] });
    const { registrarRecebimento } = await import("@/lib/financeiro/parcelas-server");
    const receber = (contaId: string) => prisma.$transaction((tx: any) => registrarRecebimento(tx, {
      empresaId: "e1", contaId, valor: 300, data: dia("2026-12-06"), contaBancariaId: "c1", origem: "MANUAL", observacao: null, usuarioId: "u1",
    }));
    recBoleto = (await receber("crRecebida")).recebimentoId;
    recSem = (await receber("crRecebidaSem")).recebimentoId;
  }, 240_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("a conta em aberto com boleto emitido avisa (o id da conta); cancelado, vencido e sem boleto não", async () => {
    const lista = await srv.candidatosDaConta("e1", "c1", "2026-12-01", "2026-12-31");
    const por = Object.fromEntries(lista.map((c) => [c.chave, c]));
    expect(por["cr:crEmitido"].boletoEmitidoContaId).toBe("crEmitido");
    expect(por["cr:crCancelado"].boletoEmitidoContaId).toBeNull();
    expect(por["cr:crVencido"].boletoEmitidoContaId).toBeNull();
    expect(por["cr:crSem"].boletoEmitidoContaId).toBeNull();
    // A outra empresa não aparece
    expect(lista.some((c) => c.chave === "cr:cr9")).toBe(false);
  });

  it("o recebimento já lançado de uma conta com boleto ainda emitido avisa; o sem boleto não", async () => {
    // Receber no Frivo não cancela o boleto: ele continua valendo no banco
    expect((await prisma.contaReceber.findUnique({ where: { id: "crRecebida" } })).boletoStatus).toBe("EMITIDO");
    const lista = await srv.candidatosDaConta("e1", "c1", "2026-12-01", "2026-12-31");
    const por = Object.fromEntries(lista.map((c) => [c.chave, c]));
    expect(por[`r:${recBoleto}`].boletoEmitidoContaId).toBe("crRecebida");
    expect(por[`r:${recSem}`].boletoEmitidoContaId).toBeNull();
    // Pagamentos e transferências não têm boleto
    expect(lista.filter((c) => c.origem !== "RECEBIMENTO" && c.origem !== "RECEBER_ABERTA").every((c) => c.boletoEmitidoContaId === undefined)).toBe(true);
  });

  it("ler os candidatos não muda nenhum boleto", async () => {
    const antes = await prisma.contaReceber.findMany({ select: { id: true, boletoStatus: true }, orderBy: { id: "asc" } });
    await srv.candidatosDaConta("e1", "c1", "2026-12-01", "2026-12-31");
    expect(await prisma.contaReceber.findMany({ select: { id: true, boletoStatus: true }, orderBy: { id: "asc" } })).toEqual(antes);
  });
});
