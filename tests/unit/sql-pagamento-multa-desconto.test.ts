/**
 * O SQL de produção (prisma/sql/2027-05-28_pagamento_multa_desconto.sql) rodado de verdade num PostgreSQL descartável,
 * POR CIMA de um banco com pagamentos já em uso:
 *  - cria só "multa" e "desconto" em "pagamentos_conta_pagar", com 0 nos pagamentos de hoje;
 *  - nenhum pagamento muda; nenhum INSERT, UPDATE nem DELETE no arquivo;
 *  - é idempotente (roda três vezes sem erro e sem mudar nada);
 *  - dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-pagamento-multa-desconto
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-05-28_pagamento_multa_desconto.sql");
const SCHEMA = `teste_pg_desconto_sql_${process.pid}`;
const PRISMA = `teste_pg_desconto_prisma_${process.pid}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

/** Produção hoje, reduzida ao que o arquivo toca */
const BASE = `
  CREATE TABLE "pagamentos_conta_pagar" (
    "id" TEXT PRIMARY KEY, "conta_pagar_id" TEXT NOT NULL, "valor" DECIMAL(12,2) NOT NULL, "juros_multa" DECIMAL(12,2)
  );
  INSERT INTO "pagamentos_conta_pagar" VALUES ('p1', 'c1', 1050.00, 50.00), ('p2', 'c2', 300.00, NULL);
`;

const colunas = (schema: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || numeric_precision || ',' || numeric_scale || ' ' || is_nullable || ' ' || coalesce(column_default, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = 'pagamentos_conta_pagar' AND column_name IN ('multa', 'desconto') ORDER BY column_name`);
const dados = () => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM (SELECT id, conta_pagar_id, valor, juros_multa FROM pagamentos_conta_pagar) t`);

describe("o arquivo é só aditivo", () => {
  const texto = readFileSync(ARQUIVO, "utf8");
  const comandos = texto.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("só ADD COLUMN IF NOT EXISTS, numa transação, sem INSERT, UPDATE, DELETE nem DROP", () => {
    expect(comandos).toContain(`ALTER TABLE "pagamentos_conta_pagar" ADD COLUMN IF NOT EXISTS "multa" DECIMAL(12,2) NOT NULL DEFAULT 0;`);
    expect(comandos).toContain(`ALTER TABLE "pagamentos_conta_pagar" ADD COLUMN IF NOT EXISTS "desconto" DECIMAL(12,2) NOT NULL DEFAULT 0;`);
    expect(comandos).toMatch(/BEGIN;[\s\S]*COMMIT;/);
    expect(comandos).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP|TRUNCATE)\b/i);
    expect(texto).toContain(`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-28_pagamento_multa_desconto.sql`);
  });
});

describe.skipIf(!URL)("SQL de produção: multa e desconto do pagamento (PostgreSQL real)", () => {
  let antes = "";

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    antes = dados();
    psql(["-f", ARQUIVO]);
  }, 120_000);

  afterAll(() => {
    if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("as duas colunas com 0 nos pagamentos de hoje; nenhum dado muda", () => {
    expect(colunas(SCHEMA)).toBe("desconto numeric 12,2 NO 0\nmulta numeric 12,2 NO 0");
    expect(sql(`SELECT string_agg(multa || '/' || desconto, ',' ORDER BY id) FROM pagamentos_conta_pagar`)).toBe("0.00/0.00,0.00/0.00");
    expect(dados()).toBe(antes);
  });

  it("é idempotente: roda de novo, com multa e desconto gravados, sem erro e sem mudar nada", () => {
    sql(`INSERT INTO pagamentos_conta_pagar (id, conta_pagar_id, valor, juros_multa, multa, desconto) VALUES ('p3', 'c3', 962.5, 12.5, 2.5, 50)`);
    const retrato = () => colunas(SCHEMA) + sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM pagamentos_conta_pagar t`);
    const r = retrato();
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]);
    expect(retrato()).toBe(r);
  });

  it("dá exatamente o que o Prisma espera (comparado com `prisma db push`)", () => {
    execFileSync("psql", [URL!, "-q", "-c", `CREATE SCHEMA ${PRISMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}` }, stdio: "pipe",
    });
    expect(colunas(SCHEMA)).toBe(colunas(PRISMA));
  });
});
