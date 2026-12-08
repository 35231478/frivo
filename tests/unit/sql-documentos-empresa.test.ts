/**
 * Licitações, fase 1 (decisão de 08/12): o SQL de produção dos Documentos da empresa
 * (prisma/sql/2027-05-06_documentos_empresa.sql) rodado de verdade num PostgreSQL descartável — as duas tabelas novas,
 * idempotente, igual ao que o Prisma espera e só aditivo.
 *   PG_TESTE_URL="postgresql://postgres:pg@localhost:5432/frivo_teste" npx vitest run tests/unit/sql-documentos-empresa
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-05-06_documentos_empresa.sql");
const SCHEMA = `teste_docemp_sql_${process.pid}`;
const PRISMA = `teste_docemp_sql_prisma_${process.pid}`;
const TABELAS = ["documentos_empresa", "documentos_empresa_config"];

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

// O mínimo das tabelas de antes; dados fictícios
const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "empresa_modulos" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "modulo" TEXT NOT NULL, "ativo" BOOLEAN NOT NULL);
  INSERT INTO "empresas" VALUES ('e1', 'Empresa A (fictícia)'), ('e2', 'Empresa B (fictícia)');
  INSERT INTO "usuarios" VALUES ('u1', 'Pessoa fictícia');
`;
const colunas = (schema: string, t: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ' ' || coalesce(datetime_precision::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, t: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' ORDER BY indexname`);
const chaves = (schema: string, t: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass ORDER BY conname`);

describe.skipIf(!URL)("SQL de produção: Documentos da empresa (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª e 3ª vez: idempotente
    psql(["-f", ARQUIVO]);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  }, 180_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("as tabelas novas são IDÊNTICAS às que o Prisma espera: colunas, tipos, padrões, índices e chaves", () => {
    for (const t of TABELAS) {
      expect(colunas(SCHEMA, t), t).toBe(colunas(PRISMA, t));
      expect(indices(SCHEMA, t), t).toBe(indices(PRISMA, t));
      expect(chaves(SCHEMA, t), t).toBe(chaves(PRISMA, t));
    }
  });

  it("uma configuração por empresa; apagar a empresa leva os documentos; apagar a pessoa só solta o responsável", () => {
    sql(`INSERT INTO "documentos_empresa_config" ("id", "empresa_id", "atualizado_em") VALUES ('c1', 'e1', now())`);
    expect(sql(`SELECT "aviso_dias" || '|' || "sites"::text FROM "documentos_empresa_config" WHERE "id" = 'c1'`)).toBe("15|{}");
    expect(() => sql(`INSERT INTO "documentos_empresa_config" ("id", "empresa_id", "atualizado_em") VALUES ('c2', 'e1', now())`)).toThrow(/documentos_empresa_config_empresa_id_key/);
    sql(`INSERT INTO "documentos_empresa" ("id", "empresa_id", "tipo", "nome", "responsavel_id", "atualizado_em") VALUES ('d1', 'e2', 'CNDT', 'CNDT', 'u1', now())`);
    sql(`INSERT INTO "documentos_empresa" ("id", "empresa_id", "tipo", "nome", "atualizado_em") VALUES ('d2', 'e2', 'CNDT', 'CNDT', now())`);
    sql(`UPDATE "documentos_empresa" SET "substituido_por_id" = 'd2' WHERE "id" = 'd1'`);
    expect(sql(`SELECT "origem" || '|' || "arquivo_pendente" FROM "documentos_empresa" WHERE "id" = 'd2'`)).toBe("MANUAL|false");
    // Apagar o mais novo devolve o anterior (fica sem "substituído por")
    sql(`DELETE FROM "documentos_empresa" WHERE "id" = 'd2'`);
    expect(sql(`SELECT coalesce("substituido_por_id", 'null') FROM "documentos_empresa" WHERE "id" = 'd1'`)).toBe("null");
    sql(`DELETE FROM "usuarios" WHERE "id" = 'u1'`);
    expect(sql(`SELECT coalesce("responsavel_id", 'null') FROM "documentos_empresa" WHERE "id" = 'd1'`)).toBe("null");
    sql(`DELETE FROM "empresas" WHERE "id" = 'e2'`);
    expect(sql(`SELECT count(*) FROM "documentos_empresa"`)).toBe("0");
  });

  it("é só aditivo: duas tabelas novas, índices e chaves guardados, numa transação; nenhum módulo ligado", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect([...fonte.matchAll(/CREATE TABLE IF NOT EXISTS "([a-z_]+)"/g)].map((m) => m[1])).toEqual(TABELAS);
    expect(fonte.match(/CREATE TABLE/g)?.length).toBe(2);
    expect(fonte).not.toMatch(/ADD COLUMN/);
    expect(fonte.match(/CREATE (?:UNIQUE )?INDEX/g)?.length).toBe(fonte.match(/CREATE (?:UNIQUE )?INDEX IF NOT EXISTS/g)?.length);
    expect(fonte.match(/IF NOT EXISTS \(\s*SELECT 1 FROM pg_constraint/g)?.length).toBe(4);
    expect(fonte.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL|RESTRICT)/g, "")).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|INSERT|empresa_modulos|perfis_acesso)\b/i);
    expect(sql(`SELECT count(*) FROM "empresa_modulos"`)).toBe("0");
    expect(fonte).toMatch(/^BEGIN;/m);
    expect(fonte).toMatch(/^COMMIT;/m);
  });
});
