/**
 * Código do centro de custo — o SQL de produção (prisma/sql/2027-07-07_centro_custo_codigo.sql): só acrescenta a coluna
 * opcional, pode rodar de novo, não muda nenhum centro e a coluna fica igual à do Prisma.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-centro-codigo
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-07_centro_custo_codigo.sql");
const SCHEMA = `teste_sql_centro_codigo_${process.pid}`;
const psql = (args: string[]) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();

describe("SQL do código do centro (leitura)", () => {
  it("uma coluna nova, dentro de BEGIN/COMMIT; nenhum dado muda; o Prisma tem a mesma coluna", () => {
    const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(corpo).toMatch(/^\s*BEGIN;[\s\S]*COMMIT;\s*$/);
    expect(corpo).toContain('ADD COLUMN IF NOT EXISTS "codigo" VARCHAR(20)');
    expect(corpo).not.toMatch(/\b(UPDATE|DELETE|INSERT|DROP|TRUNCATE|RENAME|NOT NULL)\b/i);
    expect(readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8")).toMatch(/model CentroCusto \{[^}]*codigo\s+String\?\s+@db\.VarChar\(20\)/);
  });
});

describe.skipIf(!URL)("SQL do código do centro (PostgreSQL real)", () => {
  beforeAll(() => { psql(["-c", `CREATE SCHEMA "${SCHEMA}"; CREATE TABLE "${SCHEMA}"."centros_custo" (id text PRIMARY KEY, nome text); INSERT INTO "${SCHEMA}"."centros_custo" VALUES ('a', 'Obra')`]); });
  afterAll(() => { psql(["-c", `DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`]); });
  it("roda duas vezes; o centro que já existe fica igual e sem código", () => {
    psql(["-f", ARQUIVO]); psql(["-f", ARQUIVO]);
    expect(psql(["-c", `SELECT id, nome, codigo IS NULL FROM centros_custo`])).toBe("a|Obra|t");
  });
});
