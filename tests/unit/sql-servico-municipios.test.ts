/**
 * IMPOSTOS POR CIDADE DE PRESTAÇÃO NO SERVIÇO (Frente F, item 7) — o SQL de produção
 * (prisma/sql/2027-06-30_servico_municipios.sql) rodado de verdade num PostgreSQL descartável, POR CIMA do banco como
 * está (empresas e serviços já cadastrados):
 *  - cria UMA tabela (servico_municipios) — e mais nada: nenhuma tabela existente muda coluna, linha, índice ou chave;
 *  - nasce vazia (sem cidade no serviço, vale o de sempre: nada muda para ninguém);
 *  - é idempotente (roda três vezes, com cidade gravada, sem erro e sem mudar nada);
 *  - a mesma cidade não entra duas vezes no serviço (entra em outro); apagar o serviço ou a empresa leva as dele;
 *  - com o SQL do INSS por cidade, dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`).
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-servico-municipios
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 60_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-30_servico_municipios.sql");
/** O que veio depois na mesma tabela (INSS por cidade): entra só na comparação com o Prisma */
const DEPOIS = path.join(RAIZ, "prisma/sql/2027-07-14_servico_municipio_inss.sql");
const SCHEMA = `teste_sql_serv_mun_${process.pid}`;
const PRISMA = `teste_sql_serv_mun_prisma_${process.pid}`;
const T = "servico_municipios";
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
  INSERT INTO "servicos" VALUES ('s1', 'e1', 'Manutenção', 5.00, true, true), ('s2', 'e1', 'Instalação', null, false, false), ('s9', 'e2', 'Da outra', null, false, false);
`;
const colunas = (schema: string, tabela: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(datetime_precision::text, '-') || ' ' || coalesce(numeric_precision::text, '-') || ',' || coalesce(numeric_scale::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, tabela: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${tabela}' ORDER BY indexname`);
const chaves = (schema: string, tabela: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${tabela}'::regclass ORDER BY conname`);
const tabelas = () => sql(`SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`).split(",");
const linhas = (tabela: string) => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM "${tabela}" t`);
const retrato = (lista: string[]) => lista.map((t) => `${t}\n${colunas(SCHEMA, t)}\n${indices(SCHEMA, t)}\n${chaves(SCHEMA, t)}\n${linhas(t)}`).join("\n=====\n");
const incluir = (id: string, empresa: string, servico: string, chave: string) =>
  sql(`INSERT INTO "${T}" ("id", "empresa_id", "servico_id", "uf", "cidade", "chave", "aliquota_iss", "iss_retido", "atualizado_em") VALUES ('${id}', '${empresa}', '${servico}', 'SP', 'Campinas', '${chave}', 2.555, true, now())`);

describe.skipIf(!URL)("SQL de produção: impostos por cidade no serviço (PostgreSQL real)", () => {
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

  it("alíquota com duas casas; ISS retido, devido no local e código vazios por padrão; a mesma cidade não entra duas vezes no serviço (em outro, sim)", () => {
    incluir("m1", "e1", "s1", "SP|campinas");
    expect(sql(`SELECT "aliquota_iss" || '|' || "iss_retido" || '|' || "iss_devido_no_local" || '|' || coalesce("codigo_municipal", '-') FROM "${T}" WHERE "id" = 'm1'`)).toBe("2.56|true|false|-");
    sql(`INSERT INTO "${T}" ("id", "empresa_id", "servico_id", "uf", "cidade", "chave", "atualizado_em") VALUES ('m0', 'e1', 's1', 'SP', 'Santos', 'SP|santos', now())`);
    expect(sql(`SELECT "iss_retido" || '|' || "iss_devido_no_local" || '|' || coalesce("aliquota_iss"::text, '-') FROM "${T}" WHERE "id" = 'm0'`)).toBe("false|false|-");
    expect(() => incluir("m2", "e1", "s1", "SP|campinas")).toThrow(/servico_municipios_servico_id_chave_key/);
    incluir("m3", "e1", "s2", "SP|campinas");
    incluir("m5", "e2", "s9", "SP|campinas");
    expect(() => incluir("m4", "nao-existe", "s1", "SP|santos2")).toThrow(/servico_municipios_empresa_id_fkey/);
    expect(() => incluir("m6", "e1", "nao-existe", "SP|santos2")).toThrow(/servico_municipios_servico_id_fkey/);
  });

  it("é IDEMPOTENTE: rodar de novo (três vezes), com cidade gravada, não dá erro e não muda nada", () => {
    const depois = retrato(tabelas());
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect(retrato(tabelas())).toBe(depois);
  });

  it("apagar o serviço leva as cidades dele; apagar a empresa, as dela — e só essas", () => {
    sql(`DELETE FROM "servicos" WHERE "id" = 's2'`);
    expect(sql(`SELECT string_agg("id", ',' ORDER BY "id") FROM "${T}"`)).toBe("m0,m1,m5");
    sql(`DELETE FROM "empresas" WHERE "id" = 'e2'`);
    expect(sql(`SELECT string_agg("id", ',' ORDER BY "id") FROM "${T}"`)).toBe("m0,m1");
  });

  it("o arquivo só ACRESCENTA: uma tabela, dois índices e duas chaves, cada um com a sua guarda — sem apagar, alterar, preencher ou criar enum", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(fonte).not.toMatch(/CREATE TYPE|ALTER TYPE|DROP |TRUNCATE|DELETE FROM|UPDATE "|ALTER COLUMN|RENAME|INSERT |ADD COLUMN/);
    expect(fonte.match(/CREATE TABLE IF NOT EXISTS "servico_municipios"/g)).toHaveLength(1);
    expect(fonte.match(/CREATE TABLE/g)).toHaveLength(1);
    expect(fonte.match(/CREATE (UNIQUE )?INDEX IF NOT EXISTS/g)).toHaveLength(2);
    expect(fonte.match(/CREATE (UNIQUE )?INDEX/g)).toHaveLength(2);
    // ALTER TABLE só para as chaves estrangeiras da tabela nova, protegidas
    expect(fonte.match(/ALTER TABLE "([a-z_]+)"/g)).toEqual(['ALTER TABLE "servico_municipios"', 'ALTER TABLE "servico_municipios"']);
    expect(fonte.match(/EXCEPTION WHEN duplicate_object THEN NULL/g)).toHaveLength(2);
    expect(fonte).toMatch(/^BEGIN;[\s\S]*COMMIT;\s*$/m);
  });

  it("dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`)", () => {
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    psql(["-f", DEPOIS]);
    expect(colunas(SCHEMA, T)).toBe(colunas(PRISMA, T));
    expect(indices(SCHEMA, T)).toBe(indices(PRISMA, T));
    expect(chaves(SCHEMA, T)).toBe(chaves(PRISMA, T));
  });
});
