/**
 * ISS POR MUNICÍPIO — o SQL de produção (prisma/sql/2027-03-29_iss_municipios.sql) rodado de verdade num PostgreSQL
 * descartável, POR CIMA do banco como está (empresas e serviços já cadastrados):
 *  - cria UMA tabela (iss_municipios) — e mais nada: nenhuma tabela existente muda coluna, linha, índice ou chave;
 *  - nasce vazia (sem cidade na tabela, vale o cadastro do serviço: nada muda para ninguém);
 *  - é idempotente (roda três vezes, com cidade gravada, sem erro e sem mudar nada);
 *  - a mesma cidade não entra duas vezes na empresa (entra em outra); apagar a empresa leva as dela;
 *  - dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`).
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-iss-municipios
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 60_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-29_iss_municipios.sql");
const SCHEMA = `teste_sql_iss_mun_${process.pid}`;
const PRISMA = `teste_sql_iss_mun_prisma_${process.pid}`;
const T = "iss_municipios";
// Os arquivos de depois que mexem nesta tabela (colunas novas): o retrato final é o que o Prisma espera
const POSTERIORES = ["prisma/sql/2027-06-11_iss_devido_no_local.sql"].map((f) => path.join(RAIZ, f));
const alteracoesDaTabela = (arquivo: string) =>
  fs.readFileSync(arquivo, "utf8").split("\n").filter((l) => l.startsWith(`ALTER TABLE "${T}"`));

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

/** O banco hoje: as empresas e os serviços (com o ISS e as retenções no cadastro) */
const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "servicos" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas"("id") ON DELETE CASCADE, "nome" TEXT NOT NULL,
    "aliquota_iss" DECIMAL(5,2), "iss_retido" BOOLEAN NOT NULL DEFAULT false, "ret_ir" BOOLEAN NOT NULL DEFAULT false);
  INSERT INTO "empresas" VALUES ('e1', 'Clima Total'), ('e2', 'Outra');
  INSERT INTO "servicos" VALUES ('s1', 'e1', 'Manutenção', 5.00, true, true);
`;
const colunas = (schema: string, tabela: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(datetime_precision::text, '-') || ' ' || coalesce(numeric_precision::text, '-') || ',' || coalesce(numeric_scale::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, tabela: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${tabela}' ORDER BY indexname`);
const chaves = (schema: string, tabela: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${tabela}'::regclass ORDER BY conname`);
const tabelas = () => sql(`SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`).split(",");
const linhas = (tabela: string) => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM "${tabela}" t`);
const retrato = (lista: string[]) => lista.map((t) => `${t}\n${colunas(SCHEMA, t)}\n${indices(SCHEMA, t)}\n${chaves(SCHEMA, t)}\n${linhas(t)}`).join("\n=====\n");
const incluir = (id: string, empresa: string, chave: string) =>
  sql(`INSERT INTO "${T}" ("id", "empresa_id", "uf", "cidade", "chave", "aliquota_iss", "iss_retido", "atualizado_em") VALUES ('${id}', '${empresa}', 'SP', 'Campinas', '${chave}', 2.555, true, now())`);

describe.skipIf(!URL)("SQL de produção: ISS por município (PostgreSQL real)", () => {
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

  it("alíquota com duas casas; retenções desmarcadas por padrão; a mesma cidade não entra duas vezes na empresa (em outra, sim)", () => {
    incluir("m1", "e1", "SP|campinas");
    expect(sql(`SELECT "aliquota_iss" || '|' || "iss_retido" || '|' || "ret_ir" || "ret_pis" || "ret_cofins" || "ret_csll" || "ret_inss" FROM "${T}" WHERE "id" = 'm1'`)).toBe("2.56|true|falsefalsefalsefalsefalse");
    expect(() => incluir("m2", "e1", "SP|campinas")).toThrow(/iss_municipios_empresa_id_chave_key/);
    incluir("m3", "e2", "SP|campinas");
    expect(() => incluir("m4", "nao-existe", "SP|santos")).toThrow(/iss_municipios_empresa_id_fkey/);
  });

  it("é IDEMPOTENTE: rodar de novo (três vezes), com cidade gravada, não dá erro e não muda nada", () => {
    const depois = retrato(tabelas());
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect(retrato(tabelas())).toBe(depois);
  });

  it("apagar a empresa leva as cidades dela — e só as dela", () => {
    sql(`DELETE FROM "empresas" WHERE "id" = 'e2'`);
    expect(sql(`SELECT string_agg("id", ',' ORDER BY "id") FROM "${T}"`)).toBe("m1");
  });

  it("o arquivo só ACRESCENTA: uma tabela e um índice único, cada um com a sua guarda — sem apagar, alterar, preencher ou criar enum", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(fonte).not.toMatch(/CREATE TYPE|ALTER TYPE|DROP |TRUNCATE|DELETE FROM|UPDATE "|ALTER COLUMN|RENAME|INSERT |ADD COLUMN|ALTER TABLE/);
    expect(fonte.match(/CREATE TABLE IF NOT EXISTS "iss_municipios"/g)).toHaveLength(1);
    expect(fonte.match(/CREATE TABLE/g)).toHaveLength(1);
    expect(fonte.match(/CREATE UNIQUE INDEX IF NOT EXISTS/g)).toHaveLength(1);
    expect(fonte.match(/CREATE (UNIQUE )?INDEX/g)).toHaveLength(1);
    expect(fonte).toMatch(/^BEGIN;[\s\S]*COMMIT;\s*$/m);
  });

  it("dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`)", () => {
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    for (const f of POSTERIORES) for (const q of alteracoesDaTabela(f)) sql(q);
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    expect(colunas(SCHEMA, T)).toBe(colunas(PRISMA, T));
    expect(indices(SCHEMA, T)).toBe(indices(PRISMA, T));
    expect(chaves(SCHEMA, T)).toBe(chaves(PRISMA, T));
  });
});
