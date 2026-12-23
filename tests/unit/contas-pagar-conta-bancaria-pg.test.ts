/**
 * Contas a pagar — conta de pagamento (P0): PostgreSQL real, rotas de verdade.
 *  - Nova despesa: sem o campo, nasce com a conta padrão da empresa; "" = sem conta; conta de outra empresa ou inativa
 *    é recusada. Editar: sem o campo não mexe; manter a atual inativa é aceito. O "banco" (do fornecedor) fica como veio.
 *  - Registrar pagamento: sem o campo, sai da conta de pagamento da conta; o nome da conta vai para "banco"; escolher
 *    outra vale; de outra empresa = 400.
 *  - Definir como pago (lote): sem escolha, cada pagamento sai da conta de pagamento da sua conta; com escolha, todos
 *    dela; de outra empresa = 400 e nada muda.
 *  - Repetição: a regra guarda a conta (a padrão, sem o campo) e as ocorrências herdam; regra antiga sem conta gera
 *    as ocorrências com a padrão.
 *  - Contas bancárias: o saldo desconta os pagamentos (desde a data do saldo inicial; estorno fora); despesas e
 *    pagamentos contam como movimento e travam a exclusão.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/contas-pagar-conta-bancaria-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cp_conta_bancaria_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const como = (empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana Souza", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const ROTAS = ["contas-pagar", "contas-pagar/[id]", "contas-pagar/[id]/pagamentos", "contas-pagar/lote", "contas-pagar/recorrencias", "contas-bancarias/[id]"];

describe.skipIf(!URL_PG)("Conta de pagamento nas contas a pagar (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    for (const r of ROTAS) await import(/* @vite-ignore */ `@/app/api/${r}/route`);

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Polar Clima", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Frio Norte", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.com", senha: "x" },
    ] });
    await prisma.fornecedor.createMany({ data: [
      { id: "f1", empresaId: "e1", nome: "Imobiliária Centro" },
      { id: "f2", empresaId: "e2", nome: "Outro" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "inter", empresaId: "e1", nome: "Inter PJ", padrao: true, saldoInicial: 1000, saldoInicialEm: new Date("2026-11-01T00:00:00Z") },
      { id: "itau", empresaId: "e1", nome: "Itaú" },
      { id: "velha", empresaId: "e1", nome: "Conta antiga", ativo: false },
      { id: "daOutra", empresaId: "e2", nome: "Padrão da outra", padrao: true },
    ] });
  }, 240_000);

  afterAll(async () => {
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  beforeEach(() => como());

  const nova = (corpo: Record<string, unknown> = {}) =>
    chamar("contas-pagar", "POST", { fornecedorId: "f1", descricao: "Aluguel", valorTotal: 500, dataVencimento: "2099-12-10", ...corpo });
  const contaDe = (id: string) => prisma.contaPagar.findUnique({ where: { id }, select: { contaBancariaId: true, banco: true } });

  it("nova despesa: a conta padrão quando o campo não vem; \"\" = sem conta; outra empresa e inativa recusadas; o banco do fornecedor fica", async () => {
    const a = await nova({ banco: "Caixa do fornecedor" });
    expect(a.status).toBe(201);
    expect(await contaDe(a.json.id)).toEqual({ contaBancariaId: "inter", banco: "Caixa do fornecedor" });
    const b = await nova({ contaBancariaId: "itau" });
    expect((await contaDe(b.json.id)).contaBancariaId).toBe("itau");
    const c = await nova({ contaBancariaId: "" });
    expect((await contaDe(c.json.id)).contaBancariaId).toBeNull();
    expect((await nova({ contaBancariaId: "daOutra" })).status).toBe(400);
    expect((await nova({ contaBancariaId: "velha" })).status).toBe(400);

    // Outra empresa: usa a padrão DELA, nunca a desta
    como("e2");
    const d = await chamar("contas-pagar", "POST", { fornecedorId: "f2", descricao: "x", valorTotal: 10 });
    expect((await contaDe(d.json.id)).contaBancariaId).toBe("daOutra");
  });

  it("editar: sem o campo não mexe; troca por outra ativa; a atual inativa pode ficar; inativa nova é recusada", async () => {
    const a = await nova();
    expect((await chamar("contas-pagar/[id]", "PUT", { descricao: "Aluguel dez" }, { id: a.json.id })).status).toBe(200);
    expect((await contaDe(a.json.id)).contaBancariaId).toBe("inter");
    await chamar("contas-pagar/[id]", "PUT", { contaBancariaId: "itau" }, { id: a.json.id });
    expect((await contaDe(a.json.id)).contaBancariaId).toBe("itau");
    expect((await chamar("contas-pagar/[id]", "PUT", { contaBancariaId: "velha" }, { id: a.json.id })).status).toBe(400);
    await prisma.contaPagar.update({ where: { id: a.json.id }, data: { contaBancariaId: "velha" } });
    expect((await chamar("contas-pagar/[id]", "PUT", { contaBancariaId: "velha", descricao: "Mantida" }, { id: a.json.id })).status).toBe(200);
  });

  it("registrar pagamento: sai da conta de pagamento da conta (nome em banco); escolher outra vale; sem conta = 400 (pergunta 7); de outra empresa = 400", async () => {
    const a = await nova({ valorTotal: 300 });
    const pagar = (corpo: Record<string, unknown>) => chamar("contas-pagar/[id]/pagamentos", "POST", { dataPagamento: "2026-11-15", ...corpo }, { id: a.json.id });
    expect((await pagar({ valor: 100 })).status).toBe(201);
    expect((await pagar({ valor: 100, contaBancariaId: "itau" })).status).toBe(201);
    for (const sem of [null, ""]) {
      const r = await pagar({ valor: 50, contaBancariaId: sem, banco: "Dinheiro do caixa" });
      expect([r.status, r.json.erro]).toEqual([400, "Informe a conta de pagamento."]);
    }
    expect((await pagar({ valor: 50, contaBancariaId: "daOutra" })).status).toBe(400);
    // Conta sem conta de pagamento: sem escolher, também 400; escolhendo, vale
    const b = await nova({ valorTotal: 80, contaBancariaId: "" });
    const pagarB = (corpo: Record<string, unknown>) => chamar("contas-pagar/[id]/pagamentos", "POST", { dataPagamento: "2026-11-15", valor: 80, ...corpo }, { id: b.json.id });
    expect((await pagarB({})).json.erro).toBe("Informe a conta de pagamento.");
    expect((await pagarB({ contaBancariaId: "itau" })).status).toBe(201);
    const ps = await prisma.pagamentoContaPagar.findMany({ where: { contaPagarId: a.json.id }, orderBy: { criadoEm: "asc" }, select: { valor: true, contaBancariaId: true, banco: true } });
    expect(ps.map((p: any) => [Number(p.valor), p.contaBancariaId, p.banco])).toEqual([[100, "inter", "Inter PJ"], [100, "itau", "Itaú"]]);
  });

  it("definir como pago (lote): sem escolha, cada uma da sua conta (a sem conta fica de fora); com escolha, todas dela; de outra empresa = 400 e nada muda", async () => {
    const x = await nova({ valorTotal: 10 }), y = await nova({ valorTotal: 20, contaBancariaId: "itau" }), z = await nova({ valorTotal: 30, contaBancariaId: "" });
    const lote = (corpo: Record<string, unknown>) => chamar("contas-pagar/lote", "POST", { acao: "baixar", data: "2026-11-20", ...corpo });
    expect((await lote({ ids: [x.json.id], contaBancariaId: "daOutra" })).status).toBe(400);
    expect(await prisma.pagamentoContaPagar.count({ where: { contaPagarId: x.json.id } })).toBe(0);

    const r = await lote({ ids: [x.json.id, y.json.id, z.json.id] });
    expect(r.status).toBe(200);
    expect(r.json.ignoradas.map((i: any) => [i.id, i.motivo])).toEqual([[z.json.id, "Sem conta de pagamento: escolha a conta no lote."]]);
    const saida = async (id: string) => (await prisma.pagamentoContaPagar.findFirst({ where: { contaPagarId: id }, select: { contaBancariaId: true, banco: true } }));
    expect(await saida(x.json.id)).toEqual({ contaBancariaId: "inter", banco: "Inter PJ" });
    expect(await saida(y.json.id)).toEqual({ contaBancariaId: "itau", banco: "Itaú" });
    expect(await saida(z.json.id)).toBeNull();
    await lote({ ids: [z.json.id], contaBancariaId: "itau" });
    expect(await saida(z.json.id)).toEqual({ contaBancariaId: "itau", banco: "Itaú" });

    const w = await nova({ valorTotal: 40 });
    await lote({ ids: [w.json.id], contaBancariaId: "itau" });
    expect(await saida(w.json.id)).toEqual({ contaBancariaId: "itau", banco: "Itaú" });
  });

  it("repetição: a regra guarda a conta (padrão sem o campo) e as ocorrências herdam; regra antiga sem conta gera com a padrão", async () => {
    const regra = (corpo: Record<string, unknown>) => chamar("contas-pagar/recorrencias", "POST", {
      descricao: "Internet", fornecedorId: "f1", passoMeses: 1, diaVencimento: 10, valor: 99, inicioAno: 2099, inicioMes: 1, ocorrencias: 3, ...corpo,
    });
    const r1 = await regra({});
    expect(r1.status).toBe(201);
    expect(r1.json.contaBancariaId).toBe("inter");
    const ocorrencias = async (id: string) => (await prisma.contaPagar.findMany({ where: { recorrenciaId: id }, select: { contaBancariaId: true } })).map((c: any) => c.contaBancariaId);
    expect(await ocorrencias(r1.json.id)).toEqual(["inter", "inter", "inter"]);
    const r2 = await regra({ contaBancariaId: "itau" });
    expect(await ocorrencias(r2.json.id)).toEqual(["itau", "itau", "itau"]);
    expect((await regra({ contaBancariaId: "daOutra" })).status).toBe(400);

    // Regra de antes da conta de pagamento (sem conta): as ocorrências novas nascem com a padrão
    const antiga = await prisma.contaPagarRecorrencia.create({ data: {
      empresaId: "e1", descricao: "Água", favorecidoNome: "Imobiliária Centro", fornecedorId: "f1", diaVencimento: 5, valor: 80, inicioAno: 2099, inicioMes: 1, fimAno: 2099, fimMes: 2,
    } });
    const { gerarContasDaRecorrencia } = await import("@/lib/financeiro/conta-pagar-recorrencia-server");
    expect(await gerarContasDaRecorrencia(antiga.id)).toBe(2);
    expect(await ocorrencias(antiga.id)).toEqual(["inter", "inter"]);
  });

  it("contas bancárias: o saldo desconta os pagamentos desde a data do saldo inicial (estorno fora); despesas e pagamentos travam a exclusão", async () => {
    const { dadosDasContas } = await import("@/lib/financeiro/contas-bancarias-server");
    const { saldosDaEmpresa } = await import("@/lib/financeiro/movimentos-server");
    const contas = await prisma.contaBancaria.findMany({ where: { empresaId: "e1" }, select: { id: true } });
    const antes = (await dadosDasContas("e1", contas)).get("inter")!;
    const saldosAntes = await saldosDaEmpresa("e1");

    const a = await nova({ valorTotal: 1000 });
    const mk = (dados: Record<string, unknown>) => prisma.pagamentoContaPagar.create({ data: { contaPagarId: a.json.id, contaBancariaId: "inter", ...dados } });
    await mk({ valor: 200, dataPagamento: new Date("2026-11-20T00:00:00Z") });
    await mk({ valor: 300, dataPagamento: new Date("2026-10-31T00:00:00Z") }); // antes do saldo inicial
    await mk({ valor: 400, dataPagamento: new Date("2026-11-21T00:00:00Z"), estornadoEm: new Date() });
    const depois = (await dadosDasContas("e1", contas)).get("inter")!;
    const cent = (v: number) => Math.round(v * 100);
    // Só o pagamento válido, depois do saldo inicial, sai da conta; nada vai para o "(Em branco)"
    expect(cent(depois.saldo)).toBe(cent(antes.saldo) - 20000);
    const saldosDepois = await saldosDaEmpresa("e1");
    expect(cent(saldosDepois.ativas)).toBe(cent(saldosAntes.ativas) - 20000);
    expect(saldosDepois.emBranco).toBe(saldosAntes.emBranco);
    expect(depois.movimentos).toBeGreaterThan(antes.movimentos);

    const r = await chamar("contas-bancarias/[id]", "DELETE", undefined, { id: "itau" });
    expect(r.status).toBe(409);
    expect(r.json.erro).toMatch(/^Excluir bloqueado: \d+ recorrências? usam? esta conta\. Inative para tirá-la dos lançamentos novos, ou troque a conta neles antes de excluir\.$/);
    // Sem recorrência nela, o que trava são as despesas e os pagamentos
    await prisma.contaPagarRecorrencia.updateMany({ where: { contaBancariaId: "itau" }, data: { contaBancariaId: null } });
    const r2 = await chamar("contas-bancarias/[id]", "DELETE", undefined, { id: "itau" });
    expect(r2.status).toBe(409);
    expect(r2.json.erro).toMatch(/^Excluir bloqueado: \d+ despesas? sa(i|em) dela( e \d+ pagamentos? sa(iu|íram) dela)?\. Inative para tirá-la dos lançamentos novos\.$/);
  });
});
