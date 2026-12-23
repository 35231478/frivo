/**
 * FECHAMENTO DO MÊS — o SQL de produção (prisma/sql/2027-07-06_fechamento_do_mes.sql) num PostgreSQL descartável, por
 * cima de um banco em uso: cria UMA tabela e um índice, não muda nada do que existe, roda três vezes sem efeito, guarda o
 * nome de quem fechou quando o usuário sai e dá exatamente o que o Prisma espera.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 60_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-06_fechamento_do_mes.sql");
const SCHEMA = `teste_sql_fecha_mes_${process.pid}`;
const PRISMA = `teste_sql_fecha_mes_prisma_${process.pid}`;
const T = "financeiro_fechamentos";

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

/** O banco hoje: o que o arquivo referencia, já em uso (o custo de pessoal tem colaborador e foto do mês) */
const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "tecnicos" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas"("id") ON DELETE CASCADE, "nome" TEXT NOT NULL);
  CREATE TABLE "folha_snapshots" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "competencia" TEXT NOT NULL, "colaborador_id" TEXT NOT NULL, "custo_total" DECIMAL(12,2) NOT NULL);
  INSERT INTO "empresas" VALUES ('e1', 'Clima Total'), ('e2', 'Outra');
  INSERT INTO "usuarios" VALUES ('u1', 'Ana'), ('u2', 'Beto');
  INSERT INTO "tecnicos" VALUES ('t1', 'e1', 'João'), ('t2', 'e1', 'Maria'), ('t3', 'e2', 'Zé');
  INSERT INTO "folha_snapshots" VALUES ('f1', 'e1', '2026-11', 't1', 4321.09);
`;
const colunas = (schema: string, tabela: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(datetime_precision::text, '-') || ' ' || coalesce(numeric_precision::text, '-') || ',' || coalesce(numeric_scale::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, tabela: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${tabela}' ORDER BY indexname`);
const chaves = (schema: string, tabela: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${tabela}'::regclass ORDER BY conname`);
const tabelas = () => sql(`SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`).split(",");
const linhas = (tabela: string) => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM "${tabela}" t`);
const retrato = (lista: string[]) => lista.map((t) => `${t}\n${colunas(SCHEMA, t)}\n${indices(SCHEMA, t)}\n${chaves(SCHEMA, t)}\n${linhas(t)}`).join("\n=====\n");
const ato = (id: string, empresa: string, usuario: string | null, acao = "FECHAR") =>
  sql(`INSERT INTO "${T}" ("id", "empresa_id", "competencia", "acao", "usuario_id", "usuario_nome") VALUES ('${id}', '${empresa}', '2026-02', '${acao}', ${usuario ? `'${usuario}'` : "NULL"}, 'Ana')`);

describe.skipIf(!URL)("SQL de produção: fechamento do mês (PostgreSQL real)", () => {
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

  it("cria UMA tabela — e mais nada: nenhuma tabela existente ganha, perde ou muda coluna, linha, índice ou chave", () => {
    expect(tabelas()).toEqual([...antes.tabelas, T].sort());
    expect(retrato(antes.tabelas)).toBe(antes.existentes);
    expect(sql(`SELECT count(*) FROM "${T}"`)).toBe("0");
    expect(sql(`SELECT count(*) FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = '${SCHEMA}' AND t.typtype = 'e'`)).toBe("0");
  });

  it("o nome de quem fez é obrigatório; a empresa precisa existir", () => {
    ato("f1", "e1", "u1");
    expect(() => sql(`INSERT INTO "${T}" ("id", "empresa_id", "competencia", "acao") VALUES ('fx', 'e1', '2026-02', 'FECHAR')`)).toThrow(/usuario_nome/);
    expect(() => ato("fy", "nao-existe", null)).toThrow(/financeiro_fechamentos_empresa_id_fkey/);
  });

  it("é IDEMPOTENTE: rodar de novo (três vezes), com lançamento gravado, não dá erro e não muda nada", () => {
    const depois = retrato(tabelas());
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect(retrato(tabelas())).toBe(depois);
  });

  it("apagar o usuário NÃO apaga o ato (o nome fica); apagar a empresa leva os dela, e só os dela", () => {
    ato("f2", "e1", "u2", "REABRIR"); ato("f3", "e2", "u2");
    sql(`DELETE FROM "usuarios" WHERE "id" = 'u2'`);
    expect(sql(`SELECT string_agg("id" || ':' || coalesce("usuario_id", '-') || ':' || "usuario_nome", ',' ORDER BY "id") FROM "${T}"`)).toBe("f1:u1:Ana,f2:-:Ana,f3:-:Ana");
    sql(`DELETE FROM "empresas" WHERE "id" = 'e2'`);
    expect(sql(`SELECT string_agg("id", ',' ORDER BY "id") FROM "${T}"`)).toBe("f1,f2");
  });

  it("o arquivo só ACRESCENTA: uma tabela e um índice, cada um com a sua guarda", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(fonte).not.toMatch(/CREATE TYPE|ALTER TYPE|DROP |TRUNCATE|DELETE FROM|UPDATE "|ALTER COLUMN|RENAME|INSERT |ADD COLUMN|ALTER TABLE/);
    expect(fonte.match(/CREATE TABLE IF NOT EXISTS/g)).toHaveLength(1);
    expect(fonte.match(/CREATE TABLE/g)).toHaveLength(1);
    expect(fonte.match(/CREATE INDEX IF NOT EXISTS/g)).toHaveLength(1);
    expect(fonte.match(/CREATE (UNIQUE )?INDEX/g)).toHaveLength(1);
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
