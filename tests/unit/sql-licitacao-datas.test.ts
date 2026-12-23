/**
 * Licitações, fase 1 (PR C): o SQL de produção das datas críticas (prisma/sql/2027-05-10_licitacao_datas.sql) rodado
 * de verdade num PostgreSQL descartável — a tabela nova, idempotente, igual ao que o Prisma espera e só aditivo.
 *   PG_TESTE_URL="postgresql://postgres:pg@localhost:5432/frivo_teste" npx vitest run tests/unit/sql-licitacao-datas
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ANTERIOR = path.join(RAIZ, "prisma/sql/2027-05-09_licitacoes.sql");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-05-10_licitacao_datas.sql");
// Os SQL seguintes que mudam as mesmas tabelas (cada um com o seu teste): a comparação com o Prisma vale depois deles
const DEPOIS = ["prisma/sql/2027-07-02_licitacoes_ponta_a_ponta.sql", "prisma/sql/2027-07-03_licitacao_obra.sql"].map((f) => path.join(RAIZ, f));
const SCHEMA = `teste_licit_datas_sql_${process.pid}`;
const PRISMA = `teste_licit_datas_sql_prisma_${process.pid}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

// O mínimo das tabelas de antes (o quadro do PR B já no banco); dados fictícios
const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "empresa_modulos" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "modulo" TEXT NOT NULL, "ativo" BOOLEAN NOT NULL);
  CREATE TABLE "perfis_acesso" ("id" TEXT PRIMARY KEY, "permissoes" JSONB NOT NULL);
  INSERT INTO "perfis_acesso" VALUES ('pf1', '{"licitacao": {"visualizar": true}}');
  INSERT INTO "empresas" VALUES ('e1', 'Empresa A (fictícia)'), ('e2', 'Empresa B (fictícia)');
  INSERT INTO "usuarios" VALUES ('u1', 'Pessoa fictícia');
`;
const colunas = (schema: string, t: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ' ' || coalesce(numeric_scale::text, '-') || ' ' || coalesce(datetime_precision::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, t: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' ORDER BY indexname`);
const chaves = (schema: string, t: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass ORDER BY conname`);

describe.skipIf(!URL)("SQL de produção: Licitações, as datas críticas (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    psql(["-f", ANTERIOR]);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª e 3ª vez: idempotente
    psql(["-f", ARQUIVO]);
    for (const f of DEPOIS) psql(["-f", f]);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  }, 180_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("a tabela nova é IDÊNTICA à que o Prisma espera: colunas, tipos, padrões, índices e chaves", () => {
    expect(colunas(SCHEMA, "licitacao_datas")).toBe(colunas(PRISMA, "licitacao_datas"));
    expect(indices(SCHEMA, "licitacao_datas")).toBe(indices(PRISMA, "licitacao_datas"));
    expect(chaves(SCHEMA, "licitacao_datas")).toBe(chaves(PRISMA, "licitacao_datas"));
    // o quadro do PR B continua igual
    expect(colunas(SCHEMA, "licitacoes")).toBe(colunas(PRISMA, "licitacoes"));
  });

  it("nasce com hora e aberta; apagar a pessoa só solta o responsável; apagar o cartão (ou a empresa) leva as datas", () => {
    sql(`INSERT INTO "licitacoes" ("id", "empresa_id", "numero", "orgao", "objeto", "atualizado_em") VALUES ('l1', 'e2', 'PE 1/2027', 'Órgão fictício', 'Objeto fictício', now()), ('l2', 'e2', 'PE 2/2027', 'Órgão fictício', 'Objeto fictício', now())`);
    sql(`INSERT INTO "licitacao_datas" ("id", "empresa_id", "licitacao_id", "tipo", "quando", "responsavel_id", "atualizado_em") VALUES ('d1', 'e2', 'l1', 'PROPOSTA', now(), 'u1', now()), ('d2', 'e2', 'l2', 'VISITA', now(), null, now())`);
    expect(sql(`SELECT "tem_hora" || '|' || coalesce("concluida_em"::text, 'null') FROM "licitacao_datas" WHERE "id" = 'd1'`)).toBe("true|null");
    sql(`DELETE FROM "usuarios" WHERE "id" = 'u1'`);
    expect(sql(`SELECT coalesce("responsavel_id", 'null') FROM "licitacao_datas" WHERE "id" = 'd1'`)).toBe("null");
    sql(`DELETE FROM "licitacoes" WHERE "id" = 'l1'`);
    expect(sql(`SELECT string_agg("id", ',') FROM "licitacao_datas"`)).toBe("d2");
    sql(`DELETE FROM "empresas" WHERE "id" = 'e2'`);
    expect(sql(`SELECT count(*) FROM "licitacao_datas"`)).toBe("0");
  });

  it("é só aditivo: uma tabela nova, índices e chaves guardados, numa transação; nenhum módulo ligado, nenhum perfil", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect([...fonte.matchAll(/CREATE TABLE IF NOT EXISTS "([a-z_]+)"/g)].map((m) => m[1])).toEqual(["licitacao_datas"]);
    expect(fonte.match(/CREATE TABLE/g)?.length).toBe(1);
    expect(fonte).not.toMatch(/ADD COLUMN/);
    expect(fonte.match(/CREATE (?:UNIQUE )?INDEX/g)?.length).toBe(fonte.match(/CREATE (?:UNIQUE )?INDEX IF NOT EXISTS/g)?.length);
    expect(fonte.match(/IF NOT EXISTS \(\s*SELECT 1 FROM pg_constraint/g)?.length).toBe(3);
    expect(fonte.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL|RESTRICT)/g, "")).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|INSERT|empresa_modulos|perfis_acesso)\b/i);
    expect(sql(`SELECT count(*) FROM "empresa_modulos"`)).toBe("0");
    expect(sql(`SELECT "permissoes"::text FROM "perfis_acesso"`)).toBe(`{"licitacao": {"visualizar": true}}`);
    expect(fonte).toMatch(/^BEGIN;/m);
    expect(fonte).toMatch(/^COMMIT;/m);
  });
});
