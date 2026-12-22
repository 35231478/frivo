/**
 * Conciliação PR4: o SQL de produção (prisma/sql/2027-06-24_conciliacao_saldo_banco.sql) rodado de verdade num
 * PostgreSQL descartável, POR CIMA de um banco com importações de extrato já feitas:
 *  - cria só "saldo_banco" e "saldo_banco_em" em "extrato_importacoes", vazias nas importações de hoje;
 *  - nenhuma importação muda; nenhum INSERT, UPDATE nem DELETE no arquivo;
 *  - é idempotente (roda três vezes sem erro e sem mudar nada);
 *  - dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-conciliacao-saldo-banco
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-24_conciliacao_saldo_banco.sql");
const SCHEMA = `teste_saldo_banco_sql_${process.pid}`;
const PRISMA = `teste_saldo_banco_prisma_${process.pid}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

/** Produção hoje, reduzida ao que o arquivo toca */
const BASE = `
  CREATE TABLE "extrato_importacoes" (
    "id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "conta_bancaria_id" TEXT NOT NULL, "arquivo_nome" TEXT NOT NULL,
    "periodo_inicio" DATE, "periodo_fim" DATE, "itens_novos" INTEGER NOT NULL DEFAULT 0
  );
  INSERT INTO "extrato_importacoes" VALUES ('i1', 'e1', 'c1', 'dez.ofx', '2026-12-01', '2026-12-18', 12), ('i2', 'e1', 'c2', 'nov.ofx', NULL, NULL, 3);
`;

const colunas = (schema: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || coalesce(numeric_precision::text, '') || ',' || coalesce(numeric_scale::text, '') || ' ' || is_nullable || ' ' || coalesce(column_default, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = 'extrato_importacoes' AND column_name IN ('saldo_banco', 'saldo_banco_em') ORDER BY column_name`);
const dados = () => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM (SELECT id, empresa_id, conta_bancaria_id, arquivo_nome, periodo_inicio, periodo_fim, itens_novos FROM extrato_importacoes) t`);

describe("o arquivo é só aditivo", () => {
  const texto = readFileSync(ARQUIVO, "utf8");
  const comandos = texto.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("só ADD COLUMN IF NOT EXISTS, numa transação, sem INSERT, UPDATE, DELETE nem DROP", () => {
    expect(comandos).toContain(`ALTER TABLE "extrato_importacoes" ADD COLUMN IF NOT EXISTS "saldo_banco" DECIMAL(14,2);`);
    expect(comandos).toContain(`ALTER TABLE "extrato_importacoes" ADD COLUMN IF NOT EXISTS "saldo_banco_em" DATE;`);
    expect(comandos).toMatch(/BEGIN;[\s\S]*COMMIT;/);
    expect(comandos).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP|TRUNCATE)\b/i);
    expect(texto).toContain(`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-24_conciliacao_saldo_banco.sql`);
  });
});

describe.skipIf(!URL)("SQL de produção: saldo do banco na importação do extrato (PostgreSQL real)", () => {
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

  it("as duas colunas, vazias nas importações de hoje; nenhum dado muda", () => {
    expect(colunas(SCHEMA)).toBe("saldo_banco numeric 14,2 YES -\nsaldo_banco_em date , YES -");
    expect(sql(`SELECT count(*) FROM extrato_importacoes WHERE saldo_banco IS NULL AND saldo_banco_em IS NULL`)).toBe("2");
    expect(dados()).toBe(antes);
  });

  it("é idempotente: roda de novo, com um saldo gravado, sem erro e sem mudar nada", () => {
    sql(`INSERT INTO extrato_importacoes (id, empresa_id, conta_bancaria_id, arquivo_nome, saldo_banco, saldo_banco_em) VALUES ('i3', 'e1', 'c1', 'dez2.ofx', 18250.75, '2026-12-18')`);
    const retrato = () => colunas(SCHEMA) + sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM extrato_importacoes t`);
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
