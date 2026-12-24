/**
 * F9 (docs/fluxo-extrato/proposta.md, Parte 6), PostgreSQL real e rotas reais: Contas financeiras.
 *  - o cadastro em passos pela rota de sempre: com o tipo, confere os três passos e devolve o erro em cada campo; grava
 *    vazio o que não vale para o tipo; a data de início vai até hoje;
 *  - o cartão: a conta que paga a fatura é outra conta ATIVA da MESMA empresa, não um cartão; a conta que paga um cartão
 *    não se exclui (a mensagem diz por quê);
 *  - a conta antiga, sem tipo, segue gravando como antes (edição parcial);
 *  - a lista (contasFinanceirasDaEmpresa) só da empresa, com tipo, banco e saldo; o detalhe (o extrato travado na
 *    conta) mostra só a conta, mesmo inativa, e nada da conta de outra empresa.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/fluxo-extrato-f9-contas-financeiras-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_f9_contas_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const AGORA = new Date("2026-12-10T15:00:00Z");
const dia = (d: string) => new Date(`${d}T00:00:00Z`);

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "u1" : "u2", name: "Ana", email: "ana@x.com", empresaId, role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const criar = (corpo: Record<string, unknown>) => chamar("cadastros/[entidade]", "POST", { entidade: "contas-bancarias" }, corpo);
const editar = (id: string, corpo: Record<string, unknown>) => chamar("cadastros/[entidade]/[id]", "PATCH", { entidade: "contas-bancarias", id }, corpo);
const excluir = (id: string) => chamar("contas-bancarias/[id]", "DELETE", { id });

const SALDO = { saldoInicial: 1000, saldoInicialEm: "2026-11-30" };
const CORRENTE = { tipo: "CORRENTE", nome: "Inter PJ", codigoBanco: "077", agencia: "0001", conta: "12345-6", modalidade: "PJ", padrao: true, ...SALDO };

vi.setConfig({ testTimeout: 90_000 });

describe.skipIf(!URL_PG)("F9: Contas financeiras (PostgreSQL real)", () => {
  let prisma: any;
  let ids: Record<string, string> = {};

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["cadastros/[entidade]", "cadastros/[entidade]/[id]", "contas-bancarias/[id]"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "b@x.com", senha: "x" },
    ] });
    await prisma.contaBancaria.createMany({ data: [
      { id: "outra", empresaId: "e2", nome: "Conta da outra", tipo: "CORRENTE", saldoInicial: 9000, saldoInicialEm: dia("2026-11-30") },
      { id: "antiga", empresaId: "e1", nome: "Bradesco antiga", banco: "Bradesco (237)" },
    ] });
  }, 240_000);

  beforeEach(() => logar());

  afterAll(async () => {
    await prisma?.$disconnect();
    if (URL_PG) execFileSync("psql", [URL_PG, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("conta corrente: sem os campos, o erro em cada um; completa, grava o tipo, a modalidade e o saldo", async () => {
    const r = await criar({ tipo: "CORRENTE", nome: "Inter PJ" });
    expect(r.status).toBe(400);
    expect(Object.keys(r.json.campos).sort()).toEqual(["agencia", "codigoBanco", "conta", "modalidade", "saldoInicial", "saldoInicialEm"]);
    const ok = await criar(CORRENTE);
    expect(ok.status).toBe(201);
    ids.inter = ok.json.id;
    const c = await prisma.contaBancaria.findUnique({ where: { id: ids.inter } });
    expect([c.tipo, c.modalidade, c.banco, Number(c.saldoInicial), c.saldoInicialEm.toISOString().slice(0, 10), c.padrao]).toEqual(["CORRENTE", "PJ", "Banco Inter", 1000, "2026-11-30", true]);
  });

  it("a data de início vai até hoje", async () => {
    const r = await criar({ ...CORRENTE, nome: "Futuro", saldoInicialEm: "2099-01-01" });
    expect(r.status).toBe(400);
    expect(r.json.campos.saldoInicialEm).toBe("A data de início vai até hoje.");
  });

  it("Caixinha: só o nome; banco e agência que vierem ficam vazios; o padrão não muda", async () => {
    const r = await criar({ tipo: "CAIXINHA", nome: "Caixa da loja", codigoBanco: "341", agencia: "9", padrao: true, ...SALDO });
    expect(r.status).toBe(201);
    ids.caixa = r.json.id;
    const c = await prisma.contaBancaria.findUnique({ where: { id: ids.caixa } });
    expect([c.tipo, c.codigoBanco, c.banco, c.agencia, c.padrao]).toEqual(["CAIXINHA", null, null, null, false]);
  });

  it("cartão: a conta que paga é da empresa, ativa e não é um cartão", async () => {
    const cartao = { tipo: "CARTAO_CREDITO", nome: "Cartão Nu", cartaoFinal: "4321", cartaoBandeira: "MASTERCARD", codigoBanco: "260", diaFechamento: 3, diaVencimento: 10, ...SALDO };
    const daOutra = await criar({ ...cartao, contaPagamentoId: "outra" });
    expect([daOutra.status, daOutra.json.campos?.contaPagamentoId]).toEqual([400, "Conta não encontrada. Atualize a página."]);
    const ok = await criar({ ...cartao, contaPagamentoId: ids.inter });
    expect(ok.status).toBe(201);
    ids.cartao = ok.json.id;
    const c = await prisma.contaBancaria.findUnique({ where: { id: ids.cartao } });
    expect([c.tipo, c.cartaoFinal, c.cartaoBandeira, c.banco, c.contaPagamentoId, c.diaFechamento, c.diaVencimento]).toEqual(["CARTAO_CREDITO", "4321", "MASTERCARD", "Nubank", ids.inter, 3, 10]);
    const porCartao = await criar({ ...cartao, nome: "Cartão 2", contaPagamentoId: ids.cartao });
    expect(porCartao.json.campos?.contaPagamentoId).toBe("A fatura é paga por uma conta, não por outro cartão.");
    await prisma.contaBancaria.update({ where: { id: ids.caixa }, data: { ativo: false } });
    const inativa = await criar({ ...cartao, nome: "Cartão 3", contaPagamentoId: ids.caixa });
    expect(inativa.json.campos?.contaPagamentoId).toBe("Conta inativa: escolha uma conta ativa.");
    // Editar o cartão mantendo a conta que já estava (mesmo que ela fique inativa) vale
    const ed = await editar(ids.cartao, { ...cartao, nome: "Cartão Nu PJ", contaPagamentoId: ids.inter });
    expect(ed.status).toBe(200);
  });

  it("caçada FI2-2: sem o tipo no corpo, a conta que paga a fatura passa pela mesma conferência", async () => {
    // conta de outra empresa, o próprio cartão e outro cartão: recusados, nada gravado
    expect((await editar(ids.cartao, { contaPagamentoId: "outra" })).json.campos?.contaPagamentoId).toBe("Conta não encontrada. Atualize a página.");
    expect((await editar(ids.cartao, { contaPagamentoId: ids.cartao })).json.campos?.contaPagamentoId).toBe("A fatura é paga por outra conta, não pelo próprio cartão.");
    expect((await prisma.contaBancaria.findUnique({ where: { id: ids.cartao } })).contaPagamentoId).toBe(ids.inter);
    // conta que não é cartão não tem conta de pagamento; criar sem o tipo também não passa
    expect((await editar("antiga", { contaPagamentoId: ids.inter })).status).toBe(400);
    expect((await prisma.contaBancaria.findUnique({ where: { id: "antiga" } })).contaPagamentoId).toBeNull();
    expect((await criar({ nome: "Sem tipo", contaPagamentoId: "outra" })).status).toBe(400);
    // a mesma conta de antes, sem o tipo, continua valendo
    expect((await editar(ids.cartao, { contaPagamentoId: ids.inter })).status).toBe(200);
  });

  it("caçada FI2-3: saldo inicial numa data que não existe é recusado (antes 30/02 virava 02/03)", async () => {
    const antes = (await prisma.contaBancaria.findUnique({ where: { id: "antiga" } })).saldoInicialEm;
    const r = await editar("antiga", { saldoInicialEm: "2026-02-30" });
    expect(r.status).toBe(400);
    expect((await prisma.contaBancaria.findUnique({ where: { id: "antiga" } })).saldoInicialEm).toEqual(antes);
  });

  it("a conta que paga um cartão não se exclui: a mensagem diz por quê e oferece inativar", async () => {
    const r = await excluir(ids.inter);
    expect(r.status).toBe(409);
    expect(r.json.erro).toMatch(/1 cartão tem a fatura paga por ela\. Inative/);
  });

  it("conta antiga, sem tipo: a edição parcial segue como antes; com o tipo, pede o que falta", async () => {
    expect((await editar("antiga", { codigoBanco: "237" })).status).toBe(200);
    const r = await editar("antiga", { tipo: "CORRENTE", nome: "Bradesco antiga", codigoBanco: "237" });
    expect(r.status).toBe(400);
    expect(Object.keys(r.json.campos).sort()).toEqual(["agencia", "conta", "modalidade", "saldoInicial", "saldoInicialEm"]);
    expect((await prisma.contaBancaria.findUnique({ where: { id: "antiga" } })).tipo).toBeNull();
  });

  it("a lista só da empresa, com tipo, banco e o saldo de hoje", async () => {
    const { contasFinanceirasDaEmpresa } = await import("@/lib/financeiro/contas-financeiras-server");
    const d = await contasFinanceirasDaEmpresa("e1", AGORA);
    expect(d.contas.map((c) => [c.nome, c.tipo, c.bancoNome, c.saldo, c.ativo])).toEqual([
      ["Inter PJ", "CORRENTE", "Banco Inter", 1000, true],
      ["Bradesco antiga", null, "Bradesco", 0, true],
      ["Caixa da loja", "CAIXINHA", "", 1000, false],
      ["Cartão Nu PJ", "CARTAO_CREDITO", "Nubank", 1000, true],
    ]);
    expect(d.total).toBe(2000);
  });

  it("o detalhe: o extrato travado na conta, mesmo inativa; conta de outra empresa não mostra nada", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    await prisma.transferenciaConta.create({ data: { id: "t1", empresaId: "e1", contaOrigemId: ids.inter, contaDestinoId: ids.caixa, data: dia("2026-12-05"), valor: 200, descricao: "Troco" } });
    const sp = { de: "2026-12-01", ate: "2026-12-31", contas: ids.inter };
    const caixa = await extratoDaEmpresa("e1", sp, AGORA, undefined, { contaTravada: ids.caixa });
    expect([...caixa.escolhidas]).toEqual([ids.caixa]);
    expect(caixa.linhas.map((l) => [l.situacao, l.tipo, l.valor, l.saldo])).toEqual([["TRANSFERIDO", "ENTRADA", 200, 1200]]);
    const outra = await extratoDaEmpresa("e1", sp, AGORA, undefined, { contaTravada: "outra" });
    expect([[...outra.escolhidas], outra.linhas.length]).toEqual([[], 0]);
  });

  it("caçada FI4-4: Exportar e Imprimir da aba Movimentações da conta inativa (contas=<id>, sem trava) trazem as linhas dela", async () => {
    const { extratoDaEmpresa } = await import("@/lib/financeiro/extrato-server");
    const e = await extratoDaEmpresa("e1", { de: "2026-12-01", ate: "2026-12-31", contas: ids.caixa }, AGORA);
    expect([...e.escolhidas]).toEqual([ids.caixa]);
    expect(e.linhas.map((l) => [l.situacao, l.valor])).toEqual([["TRANSFERIDO", 200]]);
  });

  it("caçada FI4-3: o padrão é só da conta corrente: trocar para cartão tira o padrão, e o PATCH sem tipo num cartão é recusado", async () => {
    const semTipo = await editar(ids.cartao, { padrao: true });
    expect([semTipo.status, semTipo.json.campos?.padrao]).toEqual([400, "Só a conta corrente pode ser a padrão."]);
    const itau = await criar({ ...CORRENTE, nome: "Itaú PJ", codigoBanco: "341" });
    expect(itau.status).toBe(201);
    expect((await prisma.contaBancaria.findUnique({ where: { id: itau.json.id } })).padrao).toBe(true);
    const virouCartao = await editar(itau.json.id, {
      tipo: "CARTAO_CREDITO", nome: "Itaú cartão", cartaoFinal: "1111", cartaoBandeira: "VISA", codigoBanco: "341", diaFechamento: 5, diaVencimento: 12,
      contaPagamentoId: ids.inter, padrao: true, ...SALDO,
    });
    expect(virouCartao.status).toBe(200);
    expect((await prisma.contaBancaria.findUnique({ where: { id: itau.json.id } })).padrao).toBe(false);
  });
});
