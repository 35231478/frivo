/**
 * ESTOQUE-CONTAGEM (parte 2) — o SQL de produção (prisma/sql/2027-03-27_produto_unidade_uso.sql) rodado de verdade num
 * PostgreSQL descartável, POR CIMA de uma tabela de produtos com linhas: duas colunas novas, vazias; a linha que já existe
 * fica igual; idempotente; igual ao que o Prisma espera.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-produto-unidade-uso
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-27_produto_unidade_uso.sql");
const SCHEMA = `teste_sql_uso_${process.pid}`;
const PRISMA = `teste_sql_uso_prisma_${process.pid}`;
const T = "produtos";

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const colunas = (schema: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ',' || coalesce(numeric_scale::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${T}' AND column_name IN ('unidade_uso', 'fator_uso') ORDER BY column_name`, schema);

describe.skipIf(!URL)("SQL de produção: unidade de uso do produto (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(`CREATE TABLE "${T}" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL, "unidade" TEXT NOT NULL DEFAULT 'un'); INSERT INTO "${T}" VALUES ('p1', 'Tubo de cobre 1/4 (fictício)', 'kg');`);
    psql(["-f", ARQUIVO]);
  }, 120_000);
  afterAll(() => { if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("duas colunas novas, vazias na linha que já existia (sem UPDATE); idempotente (três vezes)", () => {
    expect(sql(`SELECT concat_ws('|', "id", "unidade", coalesce("unidade_uso", '-'), coalesce("fator_uso"::text, '-')) FROM "${T}"`)).toBe("p1|kg|-|-");
    const antes = colunas(SCHEMA);
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect(colunas(SCHEMA)).toBe(antes);
    sql(`UPDATE "${T}" SET "unidade_uso" = 'm', "fator_uso" = 0.123 WHERE "id" = 'p1'`);
    expect(sql(`SELECT "fator_uso" FROM "${T}"`)).toBe("0.123000");
  });

  it("só ADD COLUMN com guarda, numa transação, só em produtos", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(fonte).not.toMatch(/CREATE TYPE|ALTER TYPE|DROP |TRUNCATE|DELETE |UPDATE |ALTER COLUMN|RENAME|INSERT |NOT NULL|DEFAULT/);
    expect(fonte.match(/ADD COLUMN IF NOT EXISTS/g)).toHaveLength(2);
    expect([...new Set([...fonte.matchAll(/ALTER TABLE "([^"]+)"/g)].map((m) => m[1]))]).toEqual([T]);
    expect(fonte).toMatch(/^BEGIN;[\s\S]*COMMIT;\s*$/m);
  });

  it("as duas colunas ficam EXATAMENTE como o Prisma espera", () => {
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    expect(colunas(SCHEMA)).toBe(colunas(PRISMA));
    expect(colunas(SCHEMA)).toBe(["fator_uso numeric YES - 14,6", "unidade_uso text YES - -,-"].join("\n"));
  }, 180_000);
});
