/**
 * EDITOR DA NOTA (Frente F, item 3b): o rascunho da emissão da NFS-e — o SQL de produção
 * (prisma/sql/2027-07-01_nfse_rascunhos.sql) rodado de verdade num PostgreSQL descartável, POR CIMA do banco como está
 * (empresas e medições já cadastradas):
 *  - cria UMA tabela (nfse_rascunhos) — e mais nada: nenhuma tabela existente muda coluna, linha, índice ou chave;
 *  - nasce vazia (sem rascunho, a emissão é a de sempre);
 *  - é idempotente (roda três vezes, com rascunho gravado, sem erro e sem mudar nada);
 *  - um rascunho por medição; apagar a medição ou a empresa leva o dela;
 *  - dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`).
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/frivo_teste" npx vitest run tests/unit/sql-nfse-rascunhos
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 60_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-01_nfse_rascunhos.sql");
const SCHEMA = `teste_sql_nfse_rasc_${process.pid}`;
const PRISMA = `teste_sql_nfse_rasc_prisma_${process.pid}`;
const T = "nfse_rascunhos";
function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

/** O banco hoje: as empresas e as medições */
const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "medicoes" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas"("id") ON DELETE CASCADE, "numero" TEXT NOT NULL);
  INSERT INTO "empresas" VALUES ('e1', 'Clima Total'), ('e2', 'Outra');
  INSERT INTO "medicoes" VALUES ('m1', 'e1', 'MED-1'), ('m2', 'e1', 'MED-2'), ('m9', 'e2', 'MED-9');
`;
const colunas = (schema: string, tabela: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(datetime_precision::text, '-') || ' ' || coalesce(numeric_precision::text, '-') || ',' || coalesce(numeric_scale::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, tabela: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${tabela}' ORDER BY indexname`);
const chaves = (schema: string, tabela: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${tabela}'::regclass ORDER BY conname`);
const tabelas = () => sql(`SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`).split(",");
const linhas = (tabela: string) => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM "${tabela}" t`);
const retrato = (lista: string[]) => lista.map((t) => `${t}\n${colunas(SCHEMA, t)}\n${indices(SCHEMA, t)}\n${chaves(SCHEMA, t)}\n${linhas(t)}`).join("\n=====\n");
const incluir = (id: string, empresa: string, medicao: string) =>
  sql(`INSERT INTO "${T}" ("id", "empresa_id", "medicao_id", "discriminacoes", "atualizado_em") VALUES ('${id}', '${empresa}', '${medicao}', '{"g1":"Manutenção de dezembro"}', now())`);

describe.skipIf(!URL)("SQL de produção: rascunho da emissão da NFS-e (PostgreSQL real)", () => {
  let antes = { tabelas: [] as string[], existentes: "" };

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    antes = { tabelas: tabelas(), existentes: retrato(tabelas()) };
    psql(["-f", ARQUIVO]);
  }, 120_000);

  afterAll(() => {
    if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("cria UMA tabela, vazia — e mais nada: nenhuma tabela existente ganha, perde ou muda coluna, linha, índice ou chave", () => {
    expect(tabelas()).toEqual([...antes.tabelas, T].sort());
    expect(retrato(antes.tabelas)).toBe(antes.existentes);
    expect(sql(`SELECT count(*) FROM "${T}"`)).toBe("0");
    expect(sql(`SELECT count(*) FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = '${SCHEMA}' AND t.typtype = 'e'`)).toBe("0");
  });

  it("descrições em JSON (vazio por padrão); quem salvou é opcional; um rascunho por medição", () => {
    incluir("r1", "e1", "m1");
    expect(sql(`SELECT "discriminacoes"->>'g1' || '|' || coalesce("atualizado_por_id", '-') FROM "${T}" WHERE "id" = 'r1'`)).toBe("Manutenção de dezembro|-");
    sql(`INSERT INTO "${T}" ("id", "empresa_id", "medicao_id", "atualizado_em") VALUES ('r0', 'e1', 'm2', now())`);
    expect(sql(`SELECT "discriminacoes"::text FROM "${T}" WHERE "id" = 'r0'`)).toBe("{}");
    expect(() => incluir("r2", "e1", "m1")).toThrow(/nfse_rascunhos_medicao_id_key/);
    incluir("r5", "e2", "m9");
    expect(() => incluir("r4", "nao-existe", "m9")).toThrow(/nfse_rascunhos_medicao_id_key|nfse_rascunhos_empresa_id_fkey/);
    expect(() => incluir("r6", "e1", "nao-existe")).toThrow(/nfse_rascunhos_medicao_id_fkey/);
  });

  it("é IDEMPOTENTE: rodar de novo (três vezes), com rascunho gravado, não dá erro e não muda nada", () => {
    const depois = retrato(tabelas());
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect(retrato(tabelas())).toBe(depois);
  });

  it("apagar a medição leva o rascunho dela; apagar a empresa, os dela — e só esses", () => {
    sql(`DELETE FROM "medicoes" WHERE "id" = 'm2'`);
    expect(sql(`SELECT string_agg("id", ',' ORDER BY "id") FROM "${T}"`)).toBe("r1,r5");
    sql(`DELETE FROM "empresas" WHERE "id" = 'e2'`);
    expect(sql(`SELECT string_agg("id", ',' ORDER BY "id") FROM "${T}"`)).toBe("r1");
  });

  it("o arquivo só ACRESCENTA: uma tabela, dois índices e duas chaves, cada um com a sua guarda — sem apagar, alterar, preencher ou criar enum", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(fonte).not.toMatch(/CREATE TYPE|ALTER TYPE|DROP |TRUNCATE|DELETE FROM|UPDATE "|ALTER COLUMN|RENAME|INSERT |ADD COLUMN/);
    expect(fonte.match(/CREATE TABLE IF NOT EXISTS "nfse_rascunhos"/g)).toHaveLength(1);
    expect(fonte.match(/CREATE TABLE/g)).toHaveLength(1);
    expect(fonte.match(/CREATE (UNIQUE )?INDEX IF NOT EXISTS/g)).toHaveLength(2);
    expect(fonte.match(/CREATE (UNIQUE )?INDEX/g)).toHaveLength(2);
    // ALTER TABLE só para as chaves estrangeiras da tabela nova, protegidas
    expect(fonte.match(/ALTER TABLE "([a-z_]+)"/g)).toEqual(['ALTER TABLE "nfse_rascunhos"', 'ALTER TABLE "nfse_rascunhos"']);
    expect(fonte.match(/EXCEPTION WHEN duplicate_object THEN NULL/g)).toHaveLength(2);
    expect(fonte).toMatch(/^BEGIN;[\s\S]*COMMIT;\s*$/m);
  });

  it("dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`)", () => {
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    expect(colunas(SCHEMA, T)).toBe(colunas(PRISMA, T));
    expect(indices(SCHEMA, T)).toBe(indices(PRISMA, T));
    expect(chaves(SCHEMA, T)).toBe(chaves(PRISMA, T));
  });
});
