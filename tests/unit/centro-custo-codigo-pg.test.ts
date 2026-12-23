/**
 * Prova das funções (linha 90): o centro de custo tem um código livre da empresa. Pelo cadastro único, com o Prisma real
 * num PostgreSQL real: grava, aparece na busca pelo código, não repete na empresa (outra empresa pode ter o mesmo) e em
 * branco volta a ficar sem código. E o SQL de produção: só a coluna nova, vazia, e pode rodar de novo.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/centro-custo-codigo-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_centro_codigo_pg_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const req = (url: string, method = "GET", corpo?: unknown) => new NextRequest(`http://localhost${url}`, {
  method, ...(corpo !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }),
});
const E = { entidade: "centros-custo" };
async function criar(corpo: unknown) {
  const { POST } = await import("@/app/api/cadastros/[entidade]/route");
  const r = await POST(req("/api/cadastros/centros-custo", "POST", corpo), { params: Promise.resolve(E) } as any);
  return { status: r.status, json: await r.json() };
}
async function editar(id: string, corpo: unknown) {
  const { PATCH } = await import("@/app/api/cadastros/[entidade]/[id]/route");
  const r = await PATCH(req(`/api/cadastros/centros-custo/${id}`, "PATCH", corpo), { params: Promise.resolve({ ...E, id }) } as any);
  return { status: r.status, json: await r.json() };
}

describe.skipIf(!URL_PG)("Centro de custo com código (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    for (const [id, cnpj] of [["e1", "12345678000190"], ["e2", "98765432000110"]]) await prisma.empresa.create({ data: { id, nome: id, cnpj, email: `${id}@x.com` } });
    await prisma.usuario.create({ data: { id: "u1", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" } });
    await prisma.centroCusto.create({ data: { id: "outra", empresaId: "e2", nome: "Obras", codigo: "1.02" } });
    sessao.atual = { user: { id: "u1", name: "Ana", email: "ana@x.com", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("grava, acha pela busca, não repete na empresa e aceita vários sem código", async () => {
    const obra = await criar({ nome: "Obra Norte", codigo: " 1.02 " });
    expect(obra.status).toBe(201);
    const id = (await prisma.centroCusto.findFirst({ where: { empresaId: "e1", nome: "Obra Norte" } })).id;
    expect((await prisma.centroCusto.findUnique({ where: { id } })).codigo).toBe("1.02");
    const dup = await criar({ nome: "Frota", codigo: "1.02" });
    expect([dup.status, dup.json.erro]).toEqual([409, "O código 1.02 já é do centro de custo “Obra Norte”."]);
    expect((await criar({ nome: "Frota" })).status).toBe(201);
    expect((await criar({ nome: "Administrativo", codigo: "" })).status).toBe(201);
    const { GET } = await import("@/app/api/cadastros/[entidade]/route");
    const lista = await (await GET(req("/api/cadastros/centros-custo?q=1.02"), { params: Promise.resolve(E) } as any)).json();
    expect(JSON.stringify(lista)).toContain("Obra Norte");
    expect(JSON.stringify(lista)).not.toContain("Frota");
    expect((await editar(id, { codigo: "1.02" })).status).toBe(200);
    expect((await editar(id, { codigo: "" })).status).toBe(200);
    expect((await prisma.centroCusto.findUnique({ where: { id } })).codigo).toBeNull();
  });

  it("SQL de produção: só a coluna nova, vazia; rodar de novo não muda nada", () => {
    const s = `${SCHEMA}_sql`, arquivo = path.join(RAIZ, "prisma/sql/2027-07-03_centro_custo_codigo.sql");
    const psql = (...a: string[]) => execFileSync("psql", [URL_PG!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...a], { env: { ...process.env, PGOPTIONS: `--search_path=${s} --client_min_messages=warning` }, encoding: "utf8" }).trim();
    try {
      psql("-c", `CREATE SCHEMA ${s}`);
      psql("-c", `CREATE TABLE centros_custo (id TEXT PRIMARY KEY, nome TEXT NOT NULL); INSERT INTO centros_custo VALUES ('a','Obras')`);
      psql("-f", arquivo);
      psql("-f", arquivo);
      expect(psql("-c", "SELECT id, nome, codigo IS NULL FROM centros_custo")).toBe("a|Obras|t");
    } finally {
      psql("-c", `DROP SCHEMA IF EXISTS ${s} CASCADE`);
    }
  });
});
