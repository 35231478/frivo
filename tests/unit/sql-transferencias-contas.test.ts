/**
 * F3 (docs/fluxo-extrato/proposta.md, Parte 3): o SQL de produção da transferência entre contas
 * (prisma/sql/2027-05-17_transferencias_contas.sql) rodado de verdade num PostgreSQL descartável — a tabela nova
 * idêntica à que o Prisma espera (colunas, índices, chaves), idempotente (3×), só aditivo, e os dois CHECKs a mais:
 * valor maior que zero e contas diferentes. Conta com transferência não se exclui (RESTRICT).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-transferencias-contas
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-05-17_transferencias_contas.sql");
/** Os SQLs que mexem nesta tabela depois dela (rodados por cima, na ordem): o Prisma de hoje já tem o que eles criam */
const POSTERIORES = ["2027-06-29_fatura_cartao_pagamento.sql"].map((f) => path.join(RAIZ, "prisma/sql", f));
const SCHEMA = `teste_transf_sql_${process.pid}`;
const PRISMA = `teste_transf_sql_prisma_${process.pid}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

// O mínimo das tabelas de antes (só o que as chaves usam); dados fictícios
const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY);
  CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY);
  CREATE TABLE "contas_bancarias" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "nome" TEXT NOT NULL);
  INSERT INTO "empresas" VALUES ('e1');
  INSERT INTO "usuarios" VALUES ('u1');
  INSERT INTO "contas_bancarias" VALUES ('inter', 'e1', 'Inter PJ'), ('itau', 'e1', 'Itaú'), ('caixa', 'e1', 'Caixinha');
`;
const colunas = (schema: string, t: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ' ' || coalesce(numeric_scale::text, '-') || ' ' || coalesce(datetime_precision::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, t: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' ORDER BY indexname`);
/** As chaves (o Prisma não cria CHECK: eles vêm à parte) */
const chaves = (schema: string, t: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass AND contype <> 'c' ORDER BY conname`);
const checks = (schema: string, t: string) => sql(`SELECT conname || ' ' || pg_get_constraintdef(c.oid) FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass AND contype = 'c' ORDER BY conname`);
const nova = (id: string, de: string, para: string, valor: string) =>
  `INSERT INTO "transferencias_contas" ("id", "empresa_id", "conta_origem_id", "conta_destino_id", "data", "valor", "descricao", "atualizado_em")
   VALUES ('${id}', 'e1', '${de}', '${para}', '2026-12-05', ${valor}, 'Reserva', now())`;

describe.skipIf(!URL)("SQL de produção: transferências entre contas (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª e 3ª vez: idempotente
    psql(["-f", ARQUIVO]);
    for (const f of POSTERIORES) psql(["-f", f]);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  }, 180_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("a tabela nova é IDÊNTICA à que o Prisma espera: colunas, tipos, padrões, índices e chaves", () => {
    expect(colunas(SCHEMA, "transferencias_contas")).toBe(colunas(PRISMA, "transferencias_contas"));
    expect(indices(SCHEMA, "transferencias_contas")).toBe(indices(PRISMA, "transferencias_contas"));
    expect(chaves(SCHEMA, "transferencias_contas")).toBe(chaves(PRISMA, "transferencias_contas"));
    expect(chaves(SCHEMA, "transferencias_contas")).toMatch(/transferencias_contas_conta_origem_id_fkey FOREIGN KEY \(conta_origem_id\) REFERENCES contas_bancarias\(id\) ON UPDATE CASCADE ON DELETE RESTRICT/);
  });

  it("os dois CHECKs (uma vez só, mesmo rodando 3×): valor maior que zero e contas diferentes", () => {
    expect(checks(SCHEMA, "transferencias_contas").split("\n")).toEqual([
      "transferencias_contas_contas_check CHECK ((conta_origem_id <> conta_destino_id))",
      "transferencias_contas_valor_check CHECK ((valor > (0)::numeric))",
    ]);
    expect(() => sql(nova("z", "inter", "itau", "0"))).toThrow(/transferencias_contas_valor_check/);
    expect(() => sql(nova("m", "inter", "inter", "10"))).toThrow(/transferencias_contas_contas_check/);
  });

  it("nasce vazia; as contas ficam como estavam; conta com transferência não se exclui, sem ela sim", () => {
    expect(sql(`SELECT count(*) FROM "transferencias_contas"`)).toBe("0");
    expect(sql(`SELECT string_agg("id" || ':' || "nome", ',' ORDER BY "id") FROM "contas_bancarias"`)).toBe("caixa:Caixinha,inter:Inter PJ,itau:Itaú");
    sql(nova("t1", "inter", "itau", "300.50"));
    expect(sql(`SELECT "valor" || '|' || "data" || '|' || coalesce("excluida_em"::text, '-') FROM "transferencias_contas"`)).toBe("300.50|2026-12-05|-");
    expect(() => sql(`DELETE FROM "contas_bancarias" WHERE "id" = 'itau'`)).toThrow(/transferencias_contas_conta_destino_id_fkey/);
    sql(`DELETE FROM "contas_bancarias" WHERE "id" = 'caixa'`);
  });
});
