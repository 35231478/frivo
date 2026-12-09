/**
 * Agenda (anotação do Edione, 07/12): a hora padrão da empresa, pela rota real com PostgreSQL real.
 *  - GET sem configuração gravada: a de fábrica (08:00); PUT grava, GET devolve a nova;
 *  - PUT recusa hora fora do formato; PUT exige Configurações › gerenciar;
 *  - a hora é da empresa da sessão (a outra empresa não vê nem muda).
 *
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/agenda-hora-padrao-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_agenda_hora_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (empresaId = "e1", permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: "u1", name: "Ana", email: "u1@x.com", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Agenda: hora padrão da empresa (PostgreSQL real)", () => {
  let prisma: any;
  let rota: typeof import("@/app/api/configuracoes/agenda/route");

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    rota = await import("@/app/api/configuracoes/agenda/route");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "e@x.test" } });
    await prisma.empresa.create({ data: { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "o@x.test" } });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  const ler = async () => { const r = await rota.GET(); return { status: r.status, json: await r.json() }; };
  const gravar = async (corpo: unknown) => {
    const r = await rota.PUT(new NextRequest("http://localhost/api/configuracoes/agenda", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
    }));
    return { status: r.status, json: await r.json() };
  };

  it("sem configuração: a de fábrica; gravar e ler de volta", async () => {
    logar();
    expect((await ler()).json).toEqual({ horaPadrao: "08:00" });
    expect((await gravar({ horaPadrao: "07:30" })).status).toBe(200);
    expect((await ler()).json).toEqual({ horaPadrao: "07:30" });
  });

  it("hora fora do formato é recusada e nada muda", async () => {
    logar();
    const r = await gravar({ horaPadrao: "25:00" });
    expect(r.status).toBe(400);
    expect((await ler()).json).toEqual({ horaPadrao: "07:30" });
  });

  it("a outra empresa continua com a de fábrica", async () => {
    logar("e2");
    expect((await ler()).json).toEqual({ horaPadrao: "08:00" });
  });

  it("a tela geral de Configurações devolve tudo no PUT e não mexe na hora padrão", async () => {
    logar();
    const geral = await import("@/app/api/configuracoes/route");
    const atual = await (await geral.GET()).json();
    const r = await geral.PUT(new NextRequest("http://localhost/api/configuracoes", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...atual, agendaHoraPadrao: "06:00" }),
    }));
    expect(r.status).toBe(200);
    expect((await ler()).json).toEqual({ horaPadrao: "07:30" });
  });

  it("sem Configurações › gerenciar não grava; quem agenda (Ordens › criar) lê", async () => {
    const p = permissoesTotais() as any;
    p.configuracoes = { ...p.configuracoes, gerenciar: false, visualizar: false };
    logar("e1", p);
    expect((await gravar({ horaPadrao: "09:00" })).status).toBe(403);
    expect((await ler()).json).toEqual({ horaPadrao: "07:30" });
  });
});
