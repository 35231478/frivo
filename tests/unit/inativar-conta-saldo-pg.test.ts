/**
 * D-15 (aprovada pelo Edione): a conta financeira com saldo não se inativa. Antes, a "Reserva QA" ficou inativa com
 * 100,00 e o saldo sumiu calado do "Saldo de todas as contas". Agora o PATCH e o DELETE (e o
 * que usa a mesma regra, verificarAtivoCadastro) recusam com
 * 409 e a mensagem; com o saldo zerado por uma transferência, inativa. O GET das transferências dá as contas com saldo.
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/inativar-conta-saldo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { chaveHojeBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_inativar_saldo_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("D-15: inativar conta financeira com saldo (PostgreSQL real)", () => {
  let prisma: any;
  const desde = new Date(`${chaveHojeBR(-10)}T00:00:00Z`);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.create({ data: { id: "uA", empresaId: "e1", nome: "Ana Souza", email: "ana@x.com", senha: "x" } });
    await prisma.contaBancaria.createMany({ data: [
      { id: "banco", empresaId: "e1", nome: "Banco", tipo: "CORRENTE", saldoInicial: 0, saldoInicialEm: desde, padrao: true },
      { id: "reserva", empresaId: "e1", nome: "Reserva", tipo: "CAIXINHA", saldoInicial: 100, saldoInicialEm: desde },
      { id: "vazia", empresaId: "e1", nome: "Vazia", tipo: "CAIXINHA", saldoInicial: 0, saldoInicialEm: desde },
      { id: "outra", empresaId: "e2", nome: "Da outra", tipo: "CORRENTE", saldoInicial: 9000, saldoInicialEm: desde },
    ] });
    sessao.atual = { user: { id: "uA", name: "Ana Souza", email: "ana@x.com", empresaId: "e1", role: "OPERADOR", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 240_000);

  afterAll(async () => {
    if (!URL_PG) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  const msg = "A conta tem saldo de R$ 100,00. Transfira o saldo para outra conta antes de inativar.";
  const ativo = async (id: string) => (await prisma.contaBancaria.findUnique({ where: { id } })).ativo;

  it("com saldo: o PATCH, o PATCH junto com a edição e o DELETE recusam com 409 e a mensagem; nada muda", async () => {
    const p = { entidade: "contas-bancarias", id: "reserva" };
    const r1 = await chamar("cadastros/[entidade]/[id]", "PATCH", p, { ativo: false });
    expect(r1.status).toBe(409);
    expect(r1.json.erro.replace(/\u00a0/g, " ")).toBe(msg);
    expect((await chamar("cadastros/[entidade]/[id]", "PATCH", p, { ativo: false, nome: "Reserva nova" })).status).toBe(409);
    expect((await chamar("cadastros/[entidade]/[id]", "DELETE", p)).status).toBe(409);
    expect(await ativo("reserva")).toBe(true);
    expect((await prisma.contaBancaria.findUnique({ where: { id: "reserva" } })).nome).toBe("Reserva");
  });

  it("a conta de outra empresa dá 404 e continua ativa", async () => {
    expect((await chamar("cadastros/[entidade]/[id]", "PATCH", { entidade: "contas-bancarias", id: "outra" }, { ativo: false })).status).toBe(404);
    expect(await ativo("outra")).toBe(true);
  });

  it("o GET das transferências dá as contas da empresa com o saldo de hoje", async () => {
    const r = await chamar("financeiro/transferencias", "GET", {});
    expect(r.status).toBe(200);
    expect(r.json.contas.map((c: any) => [c.id, c.saldo])).toEqual(expect.arrayContaining([["reserva", 100], ["vazia", 0], ["banco", 0]]));
    expect(r.json.contas.find((c: any) => c.id === "outra")).toBeUndefined();
  });

  it("transferido o saldo, inativa; sem saldo, inativa direto; reativar não pergunta saldo", async () => {
    const t = await chamar("financeiro/transferencias", "POST", {}, { contaOrigemId: "reserva", contaDestinoId: "banco", descricao: "Saldo de Reserva antes de inativar", data: chaveHojeBR(), valor: 100 });
    expect(t.status).toBe(201);
    expect((await chamar("cadastros/[entidade]/[id]", "PATCH", { entidade: "contas-bancarias", id: "reserva" }, { ativo: false })).status).toBe(200);
    expect(await ativo("reserva")).toBe(false);
    expect((await chamar("cadastros/[entidade]/[id]", "PATCH", { entidade: "contas-bancarias", id: "vazia" }, { ativo: false })).status).toBe(200);
    expect((await chamar("cadastros/[entidade]/[id]", "PATCH", { entidade: "contas-bancarias", id: "reserva" }, { ativo: true })).status).toBe(200);
  });
});
