/**
 * O SQL de produção (prisma/sql/2027-05-20_rateio_contas_receber.sql) rodado de verdade num PostgreSQL descartável,
 * POR CIMA de um banco com contas, categorias e centros já em uso:
 *  - cria só as duas tabelas do rateio ("conta_receber_rateios" e "conta_receber_rateio_centros"), com índices e FKs;
 *  - nenhuma conta, categoria ou centro muda; nenhum INSERT nem UPDATE (as tabelas nascem vazias);
 *  - as travas: categoria não repete na conta, centro não repete na linha; a conta sai e o rateio sai junto; categoria
 *    e centro em uso não saem (RESTRICT);
 *  - é idempotente (roda três vezes, com rateio gravado, sem erro e sem mudar nada);
 *  - dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-rateio-contas-receber
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-05-20_rateio_contas_receber.sql");
const SCHEMA = `teste_rt_sql_${process.pid}`;
const PRISMA = `teste_rt_prisma_${process.pid}`;
const R = "conta_receber_rateios";
const RC = "conta_receber_rateio_centros";

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

/** Produção hoje, reduzida ao que o arquivo toca */
const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "categorias_financeiras" (
    "id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "nome" TEXT NOT NULL, "ativo" BOOLEAN NOT NULL DEFAULT true
  );
  CREATE TABLE "centros_custo" (
    "id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "nome" TEXT NOT NULL, "ativo" BOOLEAN NOT NULL DEFAULT true
  );
  CREATE TABLE "contas_receber" (
    "id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "categoria_id" TEXT REFERENCES "categorias_financeiras" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    "centro_custo_id" TEXT REFERENCES "centros_custo" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    "categoria" TEXT, "valor" DECIMAL(12,2) NOT NULL
  );
  INSERT INTO "empresas" VALUES ('e1', 'Clima Total'), ('e2', 'Frio Norte');
  INSERT INTO "categorias_financeiras" ("id", "empresa_id", "nome") VALUES ('serv', 'e1', 'Serviços avulsos'), ('pecas', 'e1', 'Venda de peças'), ('k2', 'e2', 'Contrato');
  INSERT INTO "centros_custo" ("id", "empresa_id", "nome") VALUES ('manut', 'e1', 'Manutenção'), ('obra', 'e1', 'Obras');
  INSERT INTO "contas_receber" VALUES ('cr1', 'e1', 'serv', 'manut', 'Serviços avulsos', 1850.00), ('cr2', 'e1', NULL, NULL, NULL, 10.00), ('cr3', 'e2', 'k2', NULL, 'Contrato', 99.90);
`;

const colunas = (schema: string, tabela: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ',' || coalesce(numeric_scale::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ORDER BY column_name`);
const indices = (schema: string, tabela: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${tabela}' ORDER BY indexname`);
const restricoes = (schema: string, tabela: string) => sql(`SELECT conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = to_regclass('${schema}."${tabela}"') ORDER BY conname`).replaceAll(`${schema}.`, "");
const tabelas = () => sql(`SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`);
const linhas = (tabela: string) => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM (SELECT * FROM "${tabela}") t`);
const retrato = () => [R, RC, "contas_receber", "categorias_financeiras", "centros_custo", "empresas"]
  .map((t) => `${t}\n${colunas(SCHEMA, t)}\n${indices(SCHEMA, t)}\n${restricoes(SCHEMA, t)}\n${linhas(t)}`).join("\n=====\n");

describe.skipIf(!URL)("SQL de produção: rateio das contas a receber (PostgreSQL real)", () => {
  let antes = "";

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    antes = ["contas_receber", "categorias_financeiras", "centros_custo", "empresas"].map((t) => `${colunas(SCHEMA, t)}\n${restricoes(SCHEMA, t)}\n${linhas(t)}`).join("\n");
    psql(["-f", ARQUIVO]);
  }, 120_000);

  afterAll(() => {
    if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("cria só as duas tabelas, com índices e FKs; nada do que existia muda e nada é gravado", () => {
    expect(tabelas()).toBe(`categorias_financeiras,centros_custo,${RC},${R},contas_receber,empresas`);
    expect(["contas_receber", "categorias_financeiras", "centros_custo", "empresas"].map((t) => `${colunas(SCHEMA, t)}\n${restricoes(SCHEMA, t)}\n${linhas(t)}`).join("\n")).toBe(antes);
    expect(colunas(SCHEMA, R).split("\n")).toEqual([
      "categoria_id text text NO - -,-",
      "conta_receber_id text text NO - -,-",
      "empresa_id text text NO - -,-",
      "id text text NO - -,-",
      "ordem integer int4 NO 0 32,0",
      "percentual numeric numeric NO - 7,4",
      "valor numeric numeric NO - 12,2",
    ]);
    expect(colunas(SCHEMA, RC).split("\n")).toEqual([
      "centro_custo_id text text NO - -,-",
      "empresa_id text text NO - -,-",
      "id text text NO - -,-",
      "percentual numeric numeric NO - 7,4",
      "rateio_id text text NO - -,-",
      "valor numeric numeric NO - 12,2",
    ]);
    const r = restricoes(SCHEMA, R);
    expect(r).toContain(`${R}_categoria_id_fkey FOREIGN KEY (categoria_id) REFERENCES categorias_financeiras(id) ON UPDATE CASCADE ON DELETE RESTRICT`);
    expect(r).toContain(`${R}_conta_receber_id_fkey FOREIGN KEY (conta_receber_id) REFERENCES contas_receber(id) ON UPDATE CASCADE ON DELETE CASCADE`);
    expect(restricoes(SCHEMA, RC)).toContain(`${RC}_centro_custo_id_fkey FOREIGN KEY (centro_custo_id) REFERENCES centros_custo(id) ON UPDATE CASCADE ON DELETE RESTRICT`);
    expect(sql(`SELECT count(*) FROM "${R}"`)).toBe("0");
    expect(sql(`SELECT count(*) FROM "${RC}"`)).toBe("0");
  });

  it("as travas: categoria não repete na conta, centro não repete na linha; em uso, categoria e centro não saem", () => {
    sql(`INSERT INTO "${R}" VALUES ('r1', 'e1', 'cr1', 'serv', 1200, 64.8649, 0), ('r2', 'e1', 'cr1', 'pecas', 650, 35.1351, 1)`);
    sql(`INSERT INTO "${RC}" VALUES ('c1', 'e1', 'r1', 'manut', 800, 66.6667), ('c2', 'e1', 'r1', 'obra', 400, 33.3333)`);
    expect(() => sql(`INSERT INTO "${R}" VALUES ('r3', 'e1', 'cr1', 'serv', 1, 0, 2)`)).toThrow(/conta_receber_id_categoria_id_key/);
    expect(() => sql(`INSERT INTO "${RC}" VALUES ('c3', 'e1', 'r1', 'manut', 1, 0)`)).toThrow(/rateio_id_centro_custo_id_key/);
    expect(() => sql(`DELETE FROM "categorias_financeiras" WHERE "id" = 'pecas'`)).toThrow(/conta_receber_rateios_categoria_id_fkey/);
    expect(() => sql(`DELETE FROM "centros_custo" WHERE "id" = 'obra'`)).toThrow(/conta_receber_rateio_centros_centro_custo_id_fkey/);
    expect(() => sql(`UPDATE "${R}" SET "percentual" = 1000 WHERE "id" = 'r1'`)).toThrow(/overflow/);
  });

  it("é idempotente: roda de novo, com rateio gravado, sem erro e sem mudar nada", () => {
    const antesDeRodar = retrato();
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]);
    expect(retrato()).toBe(antesDeRodar);
  });

  it("a conta sai e o rateio sai junto (linhas e centros)", () => {
    sql(`DELETE FROM "contas_receber" WHERE "id" = 'cr1'`);
    expect(sql(`SELECT count(*) FROM "${R}"`)).toBe("0");
    expect(sql(`SELECT count(*) FROM "${RC}"`)).toBe("0");
  });

  it("dá exatamente o que o Prisma espera (comparado com `prisma db push`)", () => {
    execFileSync("psql", [URL!, "-q", "-c", `CREATE SCHEMA ${PRISMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}` }, stdio: "pipe",
    });
    for (const t of [R, RC]) {
      expect(colunas(SCHEMA, t)).toBe(colunas(PRISMA, t));
      expect(indices(SCHEMA, t)).toBe(indices(PRISMA, t));
      expect(restricoes(SCHEMA, t)).toBe(restricoes(PRISMA, t));
    }
  });
});
