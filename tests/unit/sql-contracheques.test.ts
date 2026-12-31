/**
 * CONTRACHEQUES DO CONTADOR — o SQL de produção (prisma/sql/2027-07-22_contracheques.sql) num PostgreSQL descartável, por cima de um
 * banco em uso: cria DUAS tabelas vazias, não muda nada do que existe, roda três vezes sem efeito e dá
 * exatamente o que o Prisma espera.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 60_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-22_contracheques.sql");
const SCHEMA = `teste_sql_contracheque_${process.pid}`;
const PRISMA = `teste_sql_contracheque_prisma_${process.pid}`;
const NOVAS = ["folha_codigos_contador", "folha_contracheques"];

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "tecnicos" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas"("id") ON DELETE CASCADE, "nome" TEXT NOT NULL);
  CREATE TABLE "colaborador_documentos" ("id" TEXT PRIMARY KEY, "colaborador_id" TEXT NOT NULL REFERENCES "tecnicos"("id") ON DELETE CASCADE, "nome" TEXT NOT NULL);
  INSERT INTO "empresas" VALUES ('e1', 'Vento Norte'), ('e2', 'Outra');
  INSERT INTO "tecnicos" VALUES ('t1', 'e1', 'João'), ('t2', 'e1', 'Zé');
  INSERT INTO "colaborador_documentos" VALUES ('d1', 't1', 'ASO'), ('d2', 't1', 'Contracheque');
`;
const colunas = (schema: string, tabela: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(character_maximum_length::text, '-') || ' ' || coalesce(datetime_precision::text, '-') || ' ' || coalesce(numeric_precision::text, '-') || ',' || coalesce(numeric_scale::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, tabela: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${tabela}' ORDER BY indexname`);
const chaves = (schema: string, tabela: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${tabela}'::regclass ORDER BY conname`);
const tabelas = () => sql(`SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`).split(",");
const linhas = (tabela: string) => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM "${tabela}" t`);
const retrato = (lista: string[]) => lista.map((t) => `${t}\n${colunas(SCHEMA, t)}\n${indices(SCHEMA, t)}\n${chaves(SCHEMA, t)}\n${linhas(t)}`).join("\n=====\n");

describe.skipIf(!URL)("SQL de produção: contracheques (PostgreSQL real)", () => {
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

  it("cria DUAS tabelas vazias, e mais nada", () => {
    expect(tabelas()).toEqual([...antes.tabelas, ...NOVAS].sort());
    expect(retrato(antes.tabelas)).toBe(antes.existentes);
    for (const t of NOVAS) expect(sql(`SELECT count(*) FROM "${t}"`)).toBe("0");
  });

  it("um contracheque por colaborador no mês e um colaborador por código; de novo, o banco recusa", () => {
    const cc = (id: string, quem: string, mes: string, doc = "NULL") => sql(`INSERT INTO "folha_contracheques" ("id","empresa_id","colaborador_id","competencia","modelo","codigo","nome","vencimentos","descontos","liquido","rubricas","documento_id","importado_por_nome") VALUES ('${id}','e1','${quem}','${mes}','FOLHA_MENSAL','12','JOAO',2000,150,1850,'[]',${doc},'Ana')`);
    cc("c1", "t1", "2026-10", "'d2'"); cc("c2", "t1", "2026-11"); cc("c3", "t2", "2026-10");
    expect(() => cc("c4", "t1", "2026-10")).toThrow(/folha_contracheques_colaborador_id_competencia_key/);
    expect(() => cc("c5", "t2", "2026-12", "'d2'")).toThrow(/folha_contracheques_documento_id_key/);
    const codigo = (id: string, empresa: string) => sql(`INSERT INTO "folha_codigos_contador" ("id","empresa_id","colaborador_id","modelo","codigo","nome") VALUES ('${id}','${empresa}','t1','FOLHA_MENSAL','12','JOAO')`);
    codigo("k1", "e1"); codigo("k2", "e2");
    expect(() => codigo("k3", "e1")).toThrow(/folha_codigos_contador_empresa_id_modelo_codigo_key/);
  });

  it("é IDEMPOTENTE: rodar de novo (três vezes), com contracheque importado, não muda nada", () => {
    const depois = retrato(tabelas());
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect(retrato(tabelas())).toBe(depois);
  });

  it("o documento apagado solta o contracheque; o colaborador apagado leva os dele", () => {
    sql(`DELETE FROM "colaborador_documentos" WHERE "id" = 'd2'`);
    expect(sql(`SELECT coalesce("documento_id", '-') FROM "folha_contracheques" WHERE "id" = 'c1'`)).toBe("-");
    sql(`DELETE FROM "tecnicos" WHERE "id" = 't1'`);
    expect(sql(`SELECT string_agg("id", ',') FROM "folha_contracheques"`)).toBe("c3");
    expect(sql(`SELECT count(*) FROM "folha_codigos_contador"`)).toBe("0");
  });

  it("o arquivo só ACRESCENTA, cada comando com a sua guarda", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(fonte).not.toMatch(/CREATE TYPE|ALTER TYPE|DROP |TRUNCATE|DELETE FROM|UPDATE "|ALTER COLUMN|RENAME|INSERT /);
    expect(fonte.match(/CREATE TABLE IF NOT EXISTS/g)).toHaveLength(2);
    expect(fonte.match(/CREATE TABLE/g)).toHaveLength(2);
    expect(fonte).not.toMatch(/ALTER TABLE/);
    expect(fonte.match(/CREATE (UNIQUE )?INDEX/g)!.length).toBe(fonte.match(/CREATE (UNIQUE )?INDEX IF NOT EXISTS/g)!.length);
    expect(fonte).toMatch(/^BEGIN;[\s\S]*COMMIT;\s*$/m);
  });

  it("dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`)", () => {
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    for (const t of NOVAS) {
      expect(colunas(SCHEMA, t)).toBe(colunas(PRISMA, t));
      expect(indices(SCHEMA, t)).toBe(indices(PRISMA, t));
      expect(chaves(SCHEMA, t)).toBe(chaves(PRISMA, t));
    }
  });
});
