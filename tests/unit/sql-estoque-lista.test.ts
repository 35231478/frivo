/**
 * ANOTAÇÕES 02/12 (Estoque) — o SQL de produção (prisma/sql/2027-04-02_estoque_lista.sql) rodado de verdade num
 * PostgreSQL descartável, POR CIMA de uma tabela de produtos com linhas: duas colunas novas, vazias; a linha que já existe
 * fica igual; idempotente (três vezes); igual ao que o Prisma espera (`prisma db push`).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-estoque-lista
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-02_estoque_lista.sql");
const SCHEMA = `teste_sql_estoque_lista_${process.pid}`;
const PRISMA = `teste_sql_estoque_lista_prisma_${process.pid}`;
const T = "produtos";

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const colunas = (schema: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(character_maximum_length::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${T}' AND column_name IN ('codigo_origem', 'local_estoque') ORDER BY column_name`, schema);

describe.skipIf(!URL)("SQL de produção: código de origem e local do produto (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(`CREATE TABLE "${T}" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL, "unidade" TEXT NOT NULL DEFAULT 'un'); INSERT INTO "${T}" VALUES ('p1', 'Gás R410A (fictício)', 'kg');`);
    psql(["-f", ARQUIVO]);
  }, 120_000);
  afterAll(() => { if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("duas colunas novas, vazias na linha que já existia (sem UPDATE); idempotente (três vezes)", () => {
    expect(sql(`SELECT concat_ws('|', "id", "nome", "unidade", coalesce("codigo_origem", '-'), coalesce("local_estoque", '-')) FROM "${T}"`)).toBe("p1|Gás R410A (fictício)|kg|-|-");
    const antes = colunas(SCHEMA);
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect(colunas(SCHEMA)).toBe(antes);
    expect(sql(`SELECT count(*) FROM "${T}"`)).toBe("1");
    sql(`UPDATE "${T}" SET "codigo_origem" = 'FLD-0042', "local_estoque" = 'Almoxarifado · B3' WHERE "id" = 'p1'`);
    expect(sql(`SELECT "codigo_origem" || '|' || "local_estoque" FROM "${T}"`)).toBe("FLD-0042|Almoxarifado · B3");
  });

  it("só ADD COLUMN com guarda, numa transação, só em produtos", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(fonte).not.toMatch(/CREATE TYPE|ALTER TYPE|DROP |TRUNCATE|DELETE |UPDATE |ALTER COLUMN|RENAME|INSERT |NOT NULL|DEFAULT|CREATE TABLE|CREATE INDEX/);
    expect(fonte.match(/ADD COLUMN IF NOT EXISTS/g)).toHaveLength(2);
    expect([...new Set([...fonte.matchAll(/ALTER TABLE "([^"]+)"/g)].map((m) => m[1]))]).toEqual([T]);
    expect(fonte).toMatch(/^BEGIN;[\s\S]*COMMIT;\s*$/m);
  });

  it("as duas colunas ficam EXATAMENTE como o Prisma espera", () => {
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    expect(colunas(SCHEMA)).toBe(colunas(PRISMA));
    expect(colunas(SCHEMA)).toBe(["codigo_origem text YES - -", "local_estoque text YES - -"].join("\n"));
  }, 180_000);
});
