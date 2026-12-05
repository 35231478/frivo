/**
 * Teste de campo 05/12, R3 (3), pela rota real com PostgreSQL real (schema descartável via `prisma db push`):
 * POST /api/ordens com o dia e sem hora grava a 1ª atividade "sem horário" (meio-dia de Brasília + marca),
 * e não mais 08:00. Com hora, a hora vale e a marca fica desligada.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/r3-sem-horario-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_r3_sem_horario_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const logar = (permissoes: Permissoes = permissoesTotais()) => {
  sessao.atual = { user: { id: "u1", name: "Ana", email: "u1@x.com", empresaId: "e1", role: "OPERADOR", permissoes, tecnicoId: null } };
};

async function criarOs(corpo: unknown) {
  const mod = await import("@/app/api/ordens/route");
  const res = await mod.POST(new NextRequest("http://localhost/api/ordens", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo),
  }));
  return { status: res.status, json: await res.json() };
}

describe.skipIf(!URL_PG)("OS aberta pelo escritório sem hora nasce sem horário (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await import("@/app/api/ordens/route");
    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "a@x.com", senha: "x" } });
    await prisma.tecnico.create({ data: { id: "t1", empresaId: "e1", nome: "João Silva", cpf: "11122233344", telefone: "11999990000" } });
    await prisma.cliente.create({ data: { id: "c1", empresaId: "e1", nome: "Hospital Santa Luzia", cpfCnpj: "11222333000181" } });
    logar();
  }, 120_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  const atividadeDa = async (id: string) =>
    (await prisma.ordemServico.findUnique({ where: { id }, include: { atividades: true } })).atividades[0];

  it("só o dia: meio-dia de Brasília com a marca sem horário (nunca 08:00)", async () => {
    const r = await criarOs({
      clienteId: "c1", descricao: "Visita técnica", prioridade: "NORMAL",
      execucao: { dataAgendada: "2026-12-10T15:00:00.000Z", semHorario: true, tecnicoIds: ["t1"], responsavelId: "t1" },
    });
    expect(r.status).toBe(201);
    const at = await atividadeDa(r.json.id);
    expect(at.semHorario).toBe(true);
    expect(at.dataAgendada.toISOString()).toBe("2026-12-10T15:00:00.000Z");
  });

  it("a marca acerta o instante para o meio-dia do mesmo dia de Brasília", async () => {
    const r = await criarOs({
      clienteId: "c1", descricao: "Visita técnica", prioridade: "NORMAL",
      execucao: { dataAgendada: "2026-12-10T11:00:00.000Z", semHorario: true, tecnicoIds: ["t1"], responsavelId: "t1" },
    });
    const at = await atividadeDa(r.json.id);
    expect(at.dataAgendada.toISOString()).toBe("2026-12-10T15:00:00.000Z");
    expect(at.semHorario).toBe(true);
  });

  it("com hora: a hora escolhida, sem a marca", async () => {
    const r = await criarOs({
      clienteId: "c1", descricao: "Visita técnica", prioridade: "NORMAL",
      execucao: { dataAgendada: "2026-12-10T17:30:00.000Z", semHorario: false, tecnicoIds: ["t1"], responsavelId: "t1" },
    });
    const at = await atividadeDa(r.json.id);
    expect(at.dataAgendada.toISOString()).toBe("2026-12-10T17:30:00.000Z");
    expect(at.semHorario).toBe(false);
  });

  it("sem data: a marca não fica ligada sozinha", async () => {
    const r = await criarOs({ clienteId: "c1", descricao: "Visita", prioridade: "NORMAL", execucao: { dataAgendada: null, semHorario: true, tecnicoIds: ["t1"], responsavelId: "t1" } });
    const at = await atividadeDa(r.json.id);
    expect(at.dataAgendada).toBeNull();
    expect(at.semHorario).toBe(false);
  });
});
