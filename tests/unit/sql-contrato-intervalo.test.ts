/**
 * Contratos: o SQL do intervalo livre ("Repetir a cada 4 meses", "a cada 2 anos") é aditivo e idempotente e bate com o
 * schema. Com PG_TESTE_URL, roda de verdade três vezes por cima de tabelas com linhas, que ficam iguais.
 */
import { afterAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-14_contrato_intervalo_meses.sql");
const sql = readFileSync(ARQUIVO, "utf8");
const comandos = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");

describe("SQL do intervalo da cobrança do contrato", () => {
  it("só ADD COLUMN IF NOT EXISTS; nenhum UPDATE, DELETE, DROP ou INSERT", () => {
    expect(comandos).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|INSERT|DEFAULT|NOT NULL)\b/i);
    expect(comandos.match(/ADD COLUMN IF NOT EXISTS/g)).toHaveLength(2);
    expect(comandos).not.toMatch(/ADD COLUMN (?!IF NOT EXISTS)/);
  });

  it("o schema tem as mesmas colunas, opcionais", () => {
    expect(schema).toMatch(/intervaloMeses\s+Int\?\s+@map\("intervalo_meses"\)/);
    expect(schema).toMatch(/intervaloContrato\s+Int\?\s+@map\("intervalo_contrato"\)/);
  });
});

const URL = process.env.PG_TESTE_URL;
const SCHEMA = `teste_sql_intervalo_${process.pid}`;
const psql = (args: string[]) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();

describe.skipIf(!URL)("SQL do intervalo da cobrança (PostgreSQL real)", () => {
  afterAll(() => { psql(["-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]); });

  it("três vezes: as colunas nascem vazias e as linhas de antes não mudam", () => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `CREATE SCHEMA ${SCHEMA};`]);
    psql(["-c", `CREATE TABLE "contratos" ("id" TEXT PRIMARY KEY, "periodicidade" TEXT NOT NULL); CREATE TABLE "orcamentos" ("id" TEXT PRIMARY KEY);
      INSERT INTO "contratos" VALUES ('c1', 'MENSAL'), ('c2', 'ANUAL'); INSERT INTO "orcamentos" VALUES ('o1');`]);
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect(psql(["-c", `SELECT string_agg(id || periodicidade || COALESCE(intervalo_meses::text, '-'), '|' ORDER BY id) FROM contratos`])).toBe("c1MENSAL-|c2ANUAL-");
    expect(psql(["-c", `SELECT string_agg(table_name || '.' || column_name || ':' || udt_name || ':' || is_nullable, ',' ORDER BY table_name) FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND column_name LIKE 'intervalo%'`]))
      .toBe("contratos.intervalo_meses:int4:YES,orcamentos.intervalo_contrato:int4:YES");
  });
});
