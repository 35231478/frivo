/**
 * O SQL de produção (prisma/sql/2027-05-24_previsao_pagamento.sql) rodado de verdade num PostgreSQL descartável,
 * POR CIMA de um banco com contas a pagar já em uso:
 *  - cria só a coluna "previsao_pagamento" (DATE, opcional) em "contas_pagar";
 *  - nenhuma conta muda: a previsão das que existem fica vazia; nenhum INSERT nem UPDATE no arquivo;
 *  - é idempotente (roda três vezes, com previsão gravada, sem erro e sem mudar nada);
 *  - dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-previsao-pagamento
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-05-24_previsao_pagamento.sql");
const SCHEMA = `teste_prevp_sql_${process.pid}`;
const PRISMA = `teste_prevp_prisma_${process.pid}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

/** Produção hoje, reduzida ao que o arquivo toca */
const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "contas_pagar" (
    "id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "numero" TEXT NOT NULL, "status" TEXT NOT NULL, "valor" DECIMAL(12,2) NOT NULL, "data_vencimento" TIMESTAMP(3)
  );
  CREATE INDEX "contas_pagar_empresa_id_status_idx" ON "contas_pagar" ("empresa_id", "status");
  INSERT INTO "empresas" VALUES ('e1', 'Clima Total'), ('e2', 'Frio Norte');
  INSERT INTO "contas_pagar" VALUES
    ('cr1', 'e1', 'CP-0001', 'PENDENTE', 616.68, '2026-12-15 00:00:00'),
    ('cr2', 'e1', 'CP-0002', 'PAGO_TOTAL', 980.00, '2026-12-10 00:00:00'),
    ('cr3', 'e2', 'CP-0001', 'VENCIDO', 99.90, NULL);
`;

const colunas = (schema: string, tabela = "contas_pagar") => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ORDER BY column_name`);
const coluna = (schema: string, nome: string) => colunas(schema).split("\n").find((l) => l.startsWith(`${nome} `));
const indices = (schema: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = 'contas_pagar' ORDER BY indexname`);
const restricoes = (schema: string) => sql(`SELECT conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = to_regclass('${schema}."contas_pagar"') ORDER BY conname`).replaceAll(`${schema}.`, "");
const tabelas = () => sql(`SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`);
const linhas = (tabela: string) => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM (SELECT * FROM "${tabela}") t`);
const retrato = () => ["contas_pagar", "empresas"].map((t) => `${t}\n${colunas(SCHEMA, t)}\n${linhas(t)}`).join("\n=====\n") + indices(SCHEMA) + restricoes(SCHEMA);

describe("o arquivo é só aditivo", () => {
  const texto = readFileSync(ARQUIVO, "utf8");
  const comandos = texto.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("um ADD COLUMN IF NOT EXISTS, numa transação, sem INSERT, UPDATE, DELETE nem DROP", () => {
    expect(comandos).toContain(`ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "previsao_pagamento" DATE;`);
    expect(comandos).toMatch(/BEGIN;[\s\S]*COMMIT;/);
    expect(comandos).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP|TRUNCATE)\b/i);
    expect(texto).toContain(`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-24_previsao_pagamento.sql`);
  });
});

describe.skipIf(!URL)("SQL de produção: previsão de pagamento (PostgreSQL real)", () => {
  let antes = "";

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    antes = `${colunas(SCHEMA)}\n${indices(SCHEMA)}\n${restricoes(SCHEMA)}\n${linhas("empresas")}\n${sql(`SELECT string_agg(id || ' ' || numero || ' ' || status || ' ' || valor || ' ' || coalesce(data_vencimento::text, '-'), ';' ORDER BY id) FROM contas_pagar`)}`;
    psql(["-f", ARQUIVO]);
  }, 120_000);

  afterAll(() => {
    if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("cria só a coluna, opcional e sem padrão; nenhuma tabela nova e nada do que existia muda", () => {
    expect(tabelas()).toBe("contas_pagar,empresas");
    expect(coluna(SCHEMA, "previsao_pagamento")).toBe("previsao_pagamento date date YES -");
    const depois = `${colunas(SCHEMA).split("\n").filter((l) => !l.startsWith("previsao_pagamento ")).join("\n")}\n${indices(SCHEMA)}\n${restricoes(SCHEMA)}\n${linhas("empresas")}\n${sql(`SELECT string_agg(id || ' ' || numero || ' ' || status || ' ' || valor || ' ' || coalesce(data_vencimento::text, '-'), ';' ORDER BY id) FROM contas_pagar`)}`;
    expect(depois).toBe(antes);
    // As contas que existem ficam com a previsão vazia
    expect(sql(`SELECT count(*) FROM "contas_pagar" WHERE "previsao_pagamento" IS NOT NULL`)).toBe("0");
  });

  it("é idempotente: roda de novo, com previsão gravada, sem erro e sem mudar nada", () => {
    sql(`UPDATE "contas_pagar" SET "previsao_pagamento" = '2026-12-20' WHERE "id" = 'cr1'`);
    const antesDeRodar = retrato();
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]);
    expect(retrato()).toBe(antesDeRodar);
    expect(sql(`SELECT "previsao_pagamento"::text FROM "contas_pagar" WHERE "id" = 'cr1'`)).toBe("2026-12-20");
  });

  it("dá exatamente o que o Prisma espera (comparado com `prisma db push`)", () => {
    execFileSync("psql", [URL!, "-q", "-c", `CREATE SCHEMA ${PRISMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}` }, stdio: "pipe",
    });
    expect(coluna(SCHEMA, "previsao_pagamento")).toBe(coluna(PRISMA, "previsao_pagamento"));
  });
});
