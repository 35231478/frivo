/**
 * TELA INICIAL (anotações de 02/12) — o SQL de produção (prisma/sql/2027-04-03_tela_inicial.sql) rodado de verdade num
 * PostgreSQL descartável, POR CIMA de uma tabela de configurações com linhas: duas colunas novas com o padrão
 * ('calendario' e 'meu-dia') em toda linha que já existe, sem UPDATE; idempotente (três vezes); só ADD COLUMN com
 * guarda; igual ao que o Prisma espera (`prisma db push`).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/sql-tela-inicial
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-03_tela_inicial.sql");
const SCHEMA = `teste_sql_tela_inicial_${process.pid}`;
const PRISMA = `teste_sql_tela_inicial_prisma_${process.pid}`;
const T = "configuracoes";
const NOVAS = ["tela_inicial_campo", "tela_inicial_escritorio"];

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const lista = NOVAS.map((c) => `'${c}'`).join(",");
const colunas = (schema: string) => sql(`SELECT string_agg(column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-'), ' | ' ORDER BY column_name)
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${T}' AND column_name IN (${lista})`, schema);
const resto = (schema: string) => sql(`SELECT string_agg(column_name || ':' || data_type, ',' ORDER BY column_name)
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${T}' AND column_name NOT IN (${lista})`, schema);

describe.skipIf(!URL)("SQL de produção: a tela inicial da empresa (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    // A BASE mínima: a tabela que o SQL toca, com linhas de duas empresas fictícias
    sql(`
      CREATE TABLE "${T}" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL UNIQUE, "os_prefixo" TEXT NOT NULL DEFAULT 'OS', "art_aviso_dias" INTEGER NOT NULL DEFAULT 30);
      INSERT INTO "${T}" ("id", "empresa_id") VALUES ('c1', 'e1'), ('c2', 'e2');
    `);
    psql(["-f", ARQUIVO]);
  }, 120_000);
  afterAll(() => { if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("duas colunas novas com o padrão em toda linha que já existia (sem UPDATE); idempotente (três vezes); o resto igual", () => {
    expect(sql(`SELECT string_agg("id" || '=' || "tela_inicial_escritorio" || '/' || "tela_inicial_campo", ',' ORDER BY "id") FROM "${T}"`))
      .toBe("c1=calendario/meu-dia,c2=calendario/meu-dia");
    const antes = [colunas(SCHEMA), resto(SCHEMA)];
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect([colunas(SCHEMA), resto(SCHEMA)]).toEqual(antes);
    expect(colunas(SCHEMA)).toBe("tela_inicial_campo text NO 'meu-dia'::text | tela_inicial_escritorio text NO 'calendario'::text");
    // linha nova também nasce com o padrão
    sql(`INSERT INTO "${T}" ("id", "empresa_id") VALUES ('c3', 'e3')`);
    expect(sql(`SELECT "tela_inicial_escritorio" || '/' || "tela_inicial_campo" FROM "${T}" WHERE "id" = 'c3'`)).toBe("calendario/meu-dia");
  });

  it("aditivo: só ADD COLUMN IF NOT EXISTS, numa transação, só em configuracoes; nada de DROP/UPDATE/RENAME", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(fonte).not.toMatch(/CREATE TYPE|ALTER TYPE|DROP |TRUNCATE|DELETE |UPDATE |ALTER COLUMN|RENAME|INSERT /);
    expect(fonte.match(/ADD COLUMN IF NOT EXISTS/g)).toHaveLength(2);
    expect([...new Set([...fonte.matchAll(/ALTER TABLE "([^"]+)"/g)].map((m) => m[1]))]).toEqual([T]);
    expect(fonte).toMatch(/^BEGIN;[\s\S]*COMMIT;\s*$/m);
    const cabecalho = fs.readFileSync(ARQUIVO, "utf8");
    expect(cabecalho).toContain("ADITIVO e IDEMPOTENTE");
    expect(cabecalho).toContain('psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-03_tela_inicial.sql');
  });

  it("as colunas ficam EXATAMENTE como o Prisma espera", () => {
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    expect(colunas(SCHEMA)).toBe(colunas(PRISMA));
  }, 180_000);
});
