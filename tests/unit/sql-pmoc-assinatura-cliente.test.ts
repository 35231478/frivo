/**
 * PMOC do zero: o SQL de produção (prisma/sql/2027-07-05_pmoc_assinatura_cliente.sql) rodado de verdade num PostgreSQL
 * descartável, POR CIMA de um banco que já tem contratos e planos: cria as duas tabelas e mais nada, é idempotente (três
 * vezes, com assinatura gravada), apaga junto com o contrato ou o plano e fica EXATAMENTE como o Prisma espera.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-pmoc-assinatura-cliente
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-05_pmoc_assinatura_cliente.sql");
const SCHEMA = `teste_assinatura_sql_${process.pid}`;
const PRISMA = `teste_assinatura_sql_prisma_${process.pid}`;
const NOVAS = ["pmoc_assinatura_planos", "pmoc_assinaturas"];

function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const lista = NOVAS.map((t) => `'${t}'`).join(",");
const retrato = (s: string) => [
  sql(`SELECT concat_ws(' ', table_name, column_name, data_type, is_nullable, coalesce(column_default, '-'), coalesce(datetime_precision::text, '-')) FROM information_schema.columns WHERE table_schema = '${s}' AND table_name IN (${lista}) ORDER BY 1`),
  sql(`SELECT indexdef FROM pg_indexes WHERE schemaname = '${s}' AND tablename IN (${lista}) ORDER BY indexname`),
  sql(`SELECT conname || ' ' || pg_get_constraintdef(c.oid) FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace WHERE n.nspname = '${s}' AND t.relname IN (${lista}) ORDER BY 1`),
].join("\n---\n").replaceAll(`${s}.`, "");

describe.skipIf(!URL)("SQL de produção: PMOC, a assinatura do cliente (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    sql(`CREATE TABLE "contratos" ("id" TEXT PRIMARY KEY); CREATE TABLE "pmocs" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL); INSERT INTO "contratos" VALUES ('k1'); INSERT INTO "pmocs" VALUES ('p1', 'PMOC 2027'), ('p2', 'Filial')`);
    psql(["-f", ARQUIVO]);
  }, 120_000);
  afterAll(() => {
    for (const s of URL ? [SCHEMA, PRISMA] : []) execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${s} CASCADE;`], { stdio: "pipe" });
  });

  it("cria as duas tabelas e mais nada; rodar três vezes não muda nada, nem com assinatura gravada", () => {
    expect(sql(`SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`)).toBe(["contratos", ...NOVAS, "pmocs"].join(","));
    sql(`INSERT INTO "pmoc_assinaturas" ("id", "empresa_id", "contrato_id", "token") VALUES ('a1', 'e1', 'k1', 't1'); INSERT INTO "pmoc_assinatura_planos" VALUES ('l1', 'a1', 'p1', 'x'), ('l2', 'a1', 'p2', 'y')`);
    const antes = retrato(SCHEMA);
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect(retrato(SCHEMA)).toBe(antes);
    expect(sql(`SELECT count(*) FROM "pmoc_assinatura_planos"`)).toBe("2");
    expect(sql(`SELECT string_agg("nome", ',' ORDER BY "id") FROM "pmocs"`)).toBe("PMOC 2027,Filial");
  });

  it("o link e o plano não se repetem; apagar o plano ou o contrato apaga o que é dele", () => {
    expect(() => sql(`INSERT INTO "pmoc_assinaturas" ("id", "empresa_id", "contrato_id", "token") VALUES ('a2', 'e1', 'k1', 't1')`)).toThrow(/token_key/);
    expect(() => sql(`INSERT INTO "pmoc_assinatura_planos" VALUES ('l3', 'a1', 'p1', 'x')`)).toThrow(/assinatura_id_pmoc_id_key/);
    sql(`DELETE FROM "pmocs" WHERE "id" = 'p2'`);
    expect(sql(`SELECT string_agg("id", ',') FROM "pmoc_assinatura_planos"`)).toBe("l1");
    sql(`DELETE FROM "contratos"`);
    expect(sql(`SELECT (SELECT count(*) FROM "pmoc_assinaturas") + (SELECT count(*) FROM "pmoc_assinatura_planos")`)).toBe("0");
  });

  it("só cria: nenhum apagar, alterar tipo, renomear ou gravar em tabela que já existe", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(fonte).not.toMatch(/DROP |TRUNCATE|(?<!ON )DELETE |(?<!ON )UPDATE |ALTER COLUMN|ADD COLUMN|RENAME|INSERT /);
    expect([...new Set([...fonte.matchAll(/ALTER TABLE "([^"]+)"/g)].map((m) => m[1]))].sort()).toEqual(NOVAS);
  });

  it("o resultado é EXATAMENTE o que o Prisma espera", () => {
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    expect(retrato(SCHEMA)).toBe(retrato(PRISMA));
  }, 180_000);
});
