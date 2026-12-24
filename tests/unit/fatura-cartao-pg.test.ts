/**
 * Cobrança C6 — as faturas do cartão no servidor (PostgreSQL real): lib/financeiro/fatura-cartao-server.
 *  - só os movimentos do cartão: a despesa paga no cartão entra na fatura do dia; a paga em outra conta, a estornada
 *    e a de conta cancelada ficam fora; a transferência da conta corrente para o cartão é o pagamento; a excluída
 *    fica fora;
 *  - o cartão de outra empresa: não encontrado; a conta corrente: não é cartão; o cartão sem os dias: pede os dias;
 *  - o filtro da conta não muda o que as outras telas somam (fontesDoRealizado sem o filtro).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/fatura-cartao-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_fatura_cartao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2027-01-20T15:00:00Z");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("Cobrança C6: faturas do cartão (PostgreSQL real)", () => {
  let prisma: any;
  let faturasDaConta: typeof import("@/lib/financeiro/fatura-cartao-server").faturasDaConta;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    ({ faturasDaConta } = await import("@/lib/financeiro/fatura-cartao-server"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "cc", empresaId: "e1", nome: "Inter PJ", tipo: "CORRENTE" },
      { id: "cx", empresaId: "e1", nome: "Caixa", tipo: "CAIXINHA" },
      { id: "cartao", empresaId: "e1", nome: "Visa Empresa", tipo: "CARTAO_CREDITO", contaPagamentoId: "cc", diaFechamento: 5, diaVencimento: 12 },
      { id: "semdias", empresaId: "e1", nome: "Master antigo", tipo: "CARTAO_CREDITO" },
      { id: "cartao2", empresaId: "e2", nome: "Cartão da outra", tipo: "CARTAO_CREDITO", diaFechamento: 5, diaVencimento: 12 },
    ] });
    const conta = (id: string, emp: string, valor: number, o: Record<string, unknown> = {}) => prisma.contaPagar.create({ data: {
      id, empresaId: emp, numero: id.toUpperCase(), fornecedor: "Posto Sol", descricao: `Compra ${id}`, valorTotal: valor, saldoRestante: 0,
      status: "PAGO_TOTAL", valorPago: valor, dataVencimento: dia("2027-01-10"), ...o,
    } });
    const pagar = (contaPagarId: string, valor: number, d: string, contaBancariaId: string, o: Record<string, unknown> = {}) =>
      prisma.pagamentoContaPagar.create({ data: { contaPagarId, valor, dataPagamento: dia(d), contaBancariaId, ...o } });
    await conta("cp1", "e1", 100.1); await pagar("cp1", 100.1, "2026-12-20", "cartao");
    await conta("cp2", "e1", 200.2); await pagar("cp2", 200.2, "2027-01-04", "cartao");
    await conta("cp3", "e1", 50); await pagar("cp3", 50, "2027-01-06", "cartao");
    // Fora da fatura: paga no caixa; estornada; de conta cancelada; de outra empresa
    await conta("cp4", "e1", 70); await pagar("cp4", 70, "2027-01-06", "cx");
    await conta("cp5", "e1", 80); await pagar("cp5", 80, "2027-01-06", "cartao", { estornadoEm: dia("2027-01-07") });
    await conta("cp6", "e1", 90, { status: "CANCELADO" }); await pagar("cp6", 90, "2027-01-06", "cartao");
    await conta("cp7", "e2", 999); await pagar("cp7", 999, "2027-01-06", "cartao2");
    await prisma.transferenciaConta.createMany({ data: [
      { id: "pag1", empresaId: "e1", contaOrigemId: "cc", contaDestinoId: "cartao", data: dia("2027-01-10"), valor: 300.3, descricao: "Pagamento da fatura de janeiro" },
      { id: "pagx", empresaId: "e1", contaOrigemId: "cc", contaDestinoId: "cartao", data: dia("2027-01-11"), valor: 5, descricao: "Excluída", excluidaEm: dia("2027-01-12") },
      { id: "outra", empresaId: "e1", contaOrigemId: "cc", contaDestinoId: "cx", data: dia("2027-01-11"), valor: 15, descricao: "Para o caixa" },
    ] });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("monta as faturas só com os movimentos do cartão: as compras do ciclo e o pagamento da conta corrente", async () => {
    const r = await faturasDaConta("e1", "cartao", AGORA);
    if (!r.ok) throw new Error(r.erro);
    expect(r.hoje).toBe("2027-01-20");
    expect(r.faturas.map((f) => f.mes)).toEqual(["2027-02", "2027-01"]);
    const [fev, jan] = r.faturas;
    expect(jan).toMatchObject({ total: 300.3, pago: 300.3, aPagar: 0, situacao: "PAGA", fechamento: "2027-01-05", vencimento: "2027-01-12" });
    expect(jan.lancamentos.map((l) => [l.numero, l.valor, l.href])).toEqual([
      ["CP1", 100.1, "/financeiro/contas-pagar/cp1"], ["CP2", 200.2, "/financeiro/contas-pagar/cp2"],
    ]);
    expect(jan.pagamentos).toEqual([{ id: "te-pag1", dia: "2027-01-10", valor: 300.3, descricao: "Pagamento da fatura de janeiro", nome: "Inter PJ" }]);
    expect(fev).toMatchObject({ total: 50, pago: 0, situacao: "ABERTA" });
    expect(fev.lancamentos.map((l) => l.numero)).toEqual(["CP3"]);
  });

  it("de outra empresa: não encontrado; conta corrente: não é cartão; cartão sem os dias: pede os dias", async () => {
    expect(await faturasDaConta("e1", "cartao2", AGORA)).toMatchObject({ ok: false, motivo: "NAO_ENCONTRADA" });
    expect(await faturasDaConta("e2", "cartao", AGORA)).toMatchObject({ ok: false, motivo: "NAO_ENCONTRADA" });
    expect(await faturasDaConta("e1", "cc", AGORA)).toMatchObject({ ok: false, motivo: "NAO_E_CARTAO" });
    expect(await faturasDaConta("e1", "semdias", AGORA)).toMatchObject({ ok: false, motivo: "SEM_DIAS" });
    const outra = await faturasDaConta("e2", "cartao2", AGORA);
    if (!outra.ok) throw new Error(outra.erro);
    expect(outra.faturas.find((f) => f.mes === "2027-02")!.lancamentos.map((l) => l.numero)).toEqual(["CP7"]);
  });

  it("o filtro da conta é só da fatura: sem ele, as fontes trazem todas as contas como antes", async () => {
    const { fontesDoRealizado } = await import("@/lib/financeiro/movimentos-server");
    const { lerPeriodo } = await import("@/lib/periodo");
    const periodo = lerPeriodo({ periodo: "todos" }, AGORA, { permitirTodos: true });
    const todas = await fontesDoRealizado("e1", periodo);
    // cp1, cp2, cp3 e cp4 (caixa): a estornada e a de conta cancelada já ficam fora na consulta
    expect(todas.pagamentos.length).toBe(4);
    expect(todas.transferencias!.map((t) => t.id).sort()).toEqual(["outra", "pag1"]);
    const doCartao = await fontesDoRealizado("e1", periodo, undefined, { contaBancariaId: "cartao" });
    expect(doCartao.pagamentos.every((p) => p.contaBancariaId === "cartao")).toBe(true);
    // As transferências vêm todas: o lado do cartão sai nas regras puras (a fatura filtra pelo contaBancariaId)
    expect(doCartao.transferencias!.map((t) => t.id).sort()).toEqual(["outra", "pag1"]);
    expect(doCartao.antigas).toEqual([]);
  });
});
