/**
 * Auditoria do Conta Azul, linha 204: excluir a conta financeira com lançamentos, com o Prisma real num PostgreSQL real
 * e a rota de verdade:
 *  - o saldo passa por uma transferência de hoje; em aberto, repetições, contratos e cartões trocam de conta; o que já
 *    foi baixado fica na conta, marcada "(Encerrada)"; a soma do dinheiro da empresa não muda;
 *  - o saldo negativo entra pela outra ponta; duas vezes seguidas grava uma transferência só;
 *  - sem destino, destino inativo ou de outra empresa, boleto ligado e fatura a pagar recusam, sem mudar nada;
 *  - sem uso, a conferência diz que pode sair de vez; reativar devolve o nome.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/encerrar-conta-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_encerrar_conta_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });
const logar = (permissoes: Permissoes = permissoesTotais()) => { sessao.atual = { user: { id: "u1", name: "Ana", email: "a@x.com", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } }; };
async function encerrar(id: string, destinoId?: string | null) {
  const mod = await import("@/app/api/contas-bancarias/[id]/encerrar/route");
  const url = `http://localhost/api/contas-bancarias/${id}/encerrar`, ctx = { params: Promise.resolve({ id }) };
  const res = destinoId === undefined ? await mod.GET(new NextRequest(url), ctx)
    : await mod.POST(new NextRequest(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ destinoId }) }), ctx);
  return { status: res.status, json: await res.json() };
}

describe.skipIf(!URL_PG)("Excluir a conta financeira com lançamentos (PostgreSQL real)", () => {
  let prisma: any;
  const d = (s: string) => new Date(`${s}T00:00:00Z`);
  const conta = (id: string, x: object = {}) => prisma.contaBancaria.create({ data: { id, empresaId: "e1", nome: `Conta ${id}`, tipo: "CORRENTE", saldoInicial: 0, saldoInicialEm: d("2026-01-01"), ...x } });
  const receber = (id: string, valor: number, contaBancariaId: string, x: object = {}) =>
    prisma.contaReceber.create({ data: { id, empresaId: "e1", clienteId: "c1", numero: `R-${id}`, descricao: id, valor, contaBancariaId, dataVencimento: d("2027-01-10"), ...x } });
  const pagar = (id: string, valorTotal: number, contaBancariaId: string, x: object = {}) =>
    prisma.contaPagar.create({ data: { id, empresaId: "e1", numero: `P-${id}`, fornecedor: "Peças", descricao: id, valorTotal, saldoRestante: valorTotal, dataVencimento: d("2027-01-10"), contaBancariaId, ...x } });
  const saldos = async () => { const { saldosDaEmpresa } = await import("@/lib/financeiro/movimentos-server"); return saldosDaEmpresa("e1"); };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=6`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia", cpfCnpj: "11222333000181" } });
    await prisma.contaBancaria.create({ data: { id: "daOutra", empresaId: "e2", nome: "Conta da outra" } });
    await conta("destino"); await conta("parada", { ativo: false });
    logar();
  }, 180_000);
  afterAll(async () => { if (prisma) { await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); await prisma.$disconnect(); } });

  it("passa o saldo e os em aberto, guarda o baixado na conta encerrada e não muda o total da empresa", async () => {
    await conta("a", { nome: "Banco Modelo", saldoInicial: 500, padrao: true });
    await conta("cartao", { tipo: "CARTAO_CREDITO", contaPagamentoId: "a" });
    await receber("baixada", 200, "a", { status: "RECEBIDO", valorRecebido: 200 });
    await prisma.contaReceberRecebimento.create({ data: { id: "rb", empresaId: "e1", contaReceberId: "baixada", valor: 200, data: d("2026-11-10"), contaBancariaId: "a", origem: "MANUAL" } });
    await receber("aberta", 90, "a", { banco: "Banco Modelo" });
    await pagar("parcial", 100, "a", { status: "PAGO_PARCIAL", valorPago: 40, saldoRestante: 60 });
    await prisma.pagamentoContaPagar.create({ data: { id: "pg", contaPagarId: "parcial", valor: 40, dataPagamento: d("2026-11-12"), contaBancariaId: "a" } });
    await pagar("cancelada", 30, "a", { status: "CANCELADO" });
    await prisma.contaPagarRecorrencia.create({ data: { id: "rep", empresaId: "e1", descricao: "Aluguel", favorecidoNome: "Imobiliária", valor: 100, contaBancariaId: "a", diaVencimento: 5, inicioAno: 2027, inicioMes: 1 } });

    const antes = await saldos();
    expect((await encerrar("a")).json).toEqual({ semUso: false, saldo: 660, tipo: "CORRENTE", bloqueio: null, emAberto: { receitas: 1, despesas: 1, receitasRepetem: 0, despesasRepetem: 1, contratos: 0, cartoes: 1 } });
    // Dois cliques ao mesmo tempo: uma encerra, a outra encontra a conta encerrada
    const r = await Promise.all([encerrar("a", "destino"), encerrar("a", "destino")]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);

    expect(await prisma.contaBancaria.findUnique({ where: { id: "a" }, select: { nome: true, ativo: true, padrao: true } })).toEqual({ nome: "Banco Modelo (Encerrada)", ativo: false, padrao: false });
    expect((await prisma.contaBancaria.findUnique({ where: { id: "destino" } })).padrao).toBe(true);
    expect((await prisma.contaBancaria.findUnique({ where: { id: "cartao" } })).contaPagamentoId).toBe("destino");
    const doReceber = async (id: string) => (await prisma.contaReceber.findUnique({ where: { id } })).contaBancariaId;
    const doPagar = async (id: string) => (await prisma.contaPagar.findUnique({ where: { id } })).contaBancariaId;
    expect([await doReceber("aberta"), await doReceber("baixada"), await doPagar("parcial"), await doPagar("cancelada")]).toEqual(["destino", "a", "destino", "a"]);
    expect((await prisma.pagamentoContaPagar.findUnique({ where: { id: "pg" } })).contaBancariaId).toBe("a");
    expect((await prisma.contaPagarRecorrencia.findUnique({ where: { id: "rep" } })).contaBancariaId).toBe("destino");
    const ts = await prisma.transferenciaConta.findMany({ where: { empresaId: "e1" } });
    expect(ts.map((t: any) => [t.contaOrigemId, t.contaDestinoId, Number(t.valor), t.descricao])).toEqual([["a", "destino", 660, "Saldo da conta encerrada Banco Modelo"]]);
    const depois = await saldos();
    expect([depois.porConta.get("a"), depois.porConta.get("destino"), depois.total]).toEqual([0, 660, antes.total]);
  });

  it("saldo negativo: o dinheiro entra na conta encerrada, saindo da outra", async () => {
    await conta("neg", { saldoInicial: -75.5 });
    expect((await encerrar("neg", "destino")).status).toBe(200);
    const s = await saldos();
    expect([s.porConta.get("neg"), s.porConta.get("destino")]).toEqual([0, 584.5]);
  });

  it("recusa sem mudar nada: sem destino, destino inativo, de outra empresa, a própria; a conta de outra empresa é 404", async () => {
    await conta("b", { saldoInicial: 10 });
    for (const destino of [null, "parada", "daOutra", "b"]) expect((await encerrar("b", destino)).status, String(destino)).toBe(400);
    expect((await prisma.contaBancaria.findUnique({ where: { id: "b" } })).ativo).toBe(true);
    expect((await encerrar("daOutra")).status).toBe(404);
    expect((await encerrar("daOutra", "destino")).status).toBe(404);
  });

  it("boleto ligado e fatura do cartão a pagar impedem, com o motivo", async () => {
    await prisma.integracaoInter.create({ data: { empresaId: "e1", contaBancariaId: "b", clientId: "x", clientSecret: "x", certificado: "x", chavePrivada: "x" } });
    const r = await encerrar("b", "destino");
    expect(r.status).toBe(409);
    expect(r.json.erro).toContain("Emite boleto");
    await conta("k", { tipo: "CARTAO_CREDITO" });
    await pagar("compra", 80, "k", { status: "PAGO_TOTAL", valorPago: 80, saldoRestante: 0 });
    await prisma.pagamentoContaPagar.create({ data: { id: "pk", contaPagarId: "compra", valor: 80, dataPagamento: d("2026-12-01"), contaBancariaId: "k" } });
    expect((await encerrar("k")).json.bloqueio).toContain("Pague a fatura antes de excluir");
    expect((await encerrar("k", "destino")).status).toBe(409);
  });

  it("sem uso, pode sair de vez; só com histórico, encerra sem pedir outra conta; reativar devolve o nome", async () => {
    await conta("nova");
    expect((await encerrar("nova")).json).toMatchObject({ semUso: true, saldo: 0, bloqueio: null });
    await conta("velha");
    await receber("antiga", 50, "velha", { status: "CANCELADO" });
    expect((await encerrar("velha", null)).json).toMatchObject({ ok: true, nome: "Conta velha (Encerrada)", destino: null });
    const { PATCH } = await import("@/app/api/cadastros/[entidade]/[id]/route");
    const res = await PATCH(new NextRequest("http://localhost/x", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ativo: true, nome: "Conta velha" }) }), { params: Promise.resolve({ entidade: "contas-bancarias", id: "velha" }) } as any);
    expect(res.status).toBe(200);
    expect(await prisma.contaBancaria.findUnique({ where: { id: "velha" }, select: { nome: true, ativo: true } })).toEqual({ nome: "Conta velha", ativo: true });
  });

  it("perda numa conta encerrada depois: o recebimento não entra nela; na conta escolhida, entra", async () => {
    await conta("sul", { nome: "Banco Sul" });
    await receber("perdida", 300, "sul", { status: "PERDA", valorPerda: 300, perdaEm: new Date() });
    await receber("volta", 100, "sul", { status: "PERDA", valorPerda: 100, perdaEm: new Date() });
    expect((await encerrar("sul", null)).status).toBe(200);
    const chamar = async (rota: "perda/reverter" | "recebimentos", id: string, corpo: object) => {
      const mod = rota === "recebimentos" ? await import("@/app/api/contas-receber/[id]/recebimentos/route") : await import("@/app/api/contas-receber/[id]/perda/reverter/route");
      const res = await mod.POST(new NextRequest("http://localhost/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }), { params: Promise.resolve({ id }) });
      return { status: res.status, erro: (await res.json()).erro };
    };
    const recusa = { status: 400, erro: "A conta Banco Sul (Encerrada) está inativa. Escolha outra conta de recebimento." };
    const { chaveHojeBR } = await import("@/lib/fuso");
    const data = chaveHojeBR(), total = async () => (await saldos()).porConta.get("sul") ?? 0;
    expect(await chamar("perda/reverter", "perdida", { modo: "RECUPERAR", valor: 300, data })).toEqual(recusa);
    expect(await prisma.contaReceber.findUnique({ where: { id: "perdida" }, select: { status: true, valorRecebido: true } }).then((c: any) => [c.status, Number(c.valorRecebido)])).toEqual(["PERDA", 0]);
    expect((await chamar("perda/reverter", "perdida", { modo: "RECUPERAR", valor: 300, data, contaBancariaId: "destino" })).status).toBe(200);
    // Voltar a cobrar não pede conta; o recebimento depois, sim
    expect((await chamar("perda/reverter", "volta", { modo: "REABRIR" })).status).toBe(200);
    expect(await chamar("recebimentos", "volta", { data })).toEqual(recusa);
    expect((await chamar("recebimentos", "volta", { data, contaBancariaId: "destino" })).status).toBeLessThan(300);
    expect(await total()).toBe(0);
    expect((await prisma.contaReceberRecebimento.findMany({ where: { contaReceberId: { in: ["perdida", "volta"] } } })).map((r: any) => r.contaBancariaId)).toEqual(["destino", "destino"]);
  });

  it("só quem cuida das contas exclui; quem não tem o Fluxo de caixa não move o saldo", async () => {
    logar({ financeiro: { visualizar: true } } as unknown as Permissoes);
    expect((await encerrar("destino", "velha")).status).toBe(403);
    logar({ configuracoes: { visualizar: true, gerenciar: true }, financeiro: { visualizar: true } } as unknown as Permissoes);
    const r = await encerrar("destino", "velha");
    expect([r.status, r.json.erro]).toEqual([403, "Mover o saldo pede a permissão Fluxo de caixa."]);
    expect((await prisma.contaBancaria.findUnique({ where: { id: "destino" } })).ativo).toBe(true);
    logar();
  });
});
