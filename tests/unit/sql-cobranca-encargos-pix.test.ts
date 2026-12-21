/**
 * Cobrança C1: o SQL de produção (prisma/sql/2027-06-25_cobranca_encargos_pix.sql) rodado de verdade num PostgreSQL
 * descartável, POR CIMA de um banco com configurações já gravadas:
 *  - cria só "pix_multa_percentual" e "pix_juros_mes_percentual" em "configuracoes", com 2 e 1 nas empresas de hoje;
 *  - nenhuma configuração muda (o boleto inclusive); nenhum INSERT, UPDATE nem DELETE no arquivo;
 *  - é idempotente (roda três vezes sem erro e sem mudar nada);
 *  - dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-cobranca-encargos-pix
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-25_cobranca_encargos_pix.sql");
const SCHEMA = `teste_encargos_pix_sql_${process.pid}`;
const PRISMA = `teste_encargos_pix_prisma_${process.pid}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

/** Produção hoje, reduzida ao que o arquivo toca */
const BASE = `
  CREATE TABLE "configuracoes" (
    "id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL UNIQUE,
    "boleto_multa_percentual" DECIMAL(5,2) NOT NULL DEFAULT 2, "boleto_juros_mes_percentual" DECIMAL(5,2) NOT NULL DEFAULT 1
  );
  INSERT INTO "configuracoes" VALUES ('c1', 'e1', 2, 1), ('c2', 'e2', 1.5, 0.5);
`;

const colunas = (schema: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || coalesce(numeric_precision::text, '') || ',' || coalesce(numeric_scale::text, '') || ' ' || is_nullable || ' ' || coalesce(column_default, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = 'configuracoes' AND column_name IN ('pix_multa_percentual', 'pix_juros_mes_percentual') ORDER BY column_name`);
const dados = () => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM (SELECT id, empresa_id, boleto_multa_percentual, boleto_juros_mes_percentual FROM configuracoes) t`);

describe("o arquivo é só aditivo", () => {
  const texto = readFileSync(ARQUIVO, "utf8");
  const comandos = texto.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("só ADD COLUMN IF NOT EXISTS, numa transação, sem INSERT, UPDATE, DELETE nem DROP", () => {
    expect(comandos).toContain(`ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "pix_multa_percentual" DECIMAL(5,2) NOT NULL DEFAULT 2;`);
    expect(comandos).toContain(`ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "pix_juros_mes_percentual" DECIMAL(5,2) NOT NULL DEFAULT 1;`);
    expect(comandos).toMatch(/BEGIN;[\s\S]*COMMIT;/);
    expect(comandos).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP|TRUNCATE)\b/i);
    expect(texto).toContain(`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-25_cobranca_encargos_pix.sql`);
  });
});

describe.skipIf(!URL)("SQL de produção: multa e juros do Pix (PostgreSQL real)", () => {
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

  it("as duas colunas, com 2 e 1 nas empresas de hoje; o boleto e o resto não mudam", () => {
    expect(colunas(SCHEMA)).toBe("pix_juros_mes_percentual numeric 5,2 NO 1\npix_multa_percentual numeric 5,2 NO 2");
    expect(sql(`SELECT count(*) FROM configuracoes WHERE pix_multa_percentual = 2 AND pix_juros_mes_percentual = 1`)).toBe("2");
    expect(dados()).toBe(antes);
  });

  it("é idempotente: roda de novo, com um valor do Pix mudado, sem erro e sem mudar nada", () => {
    sql(`INSERT INTO configuracoes (id, empresa_id, pix_multa_percentual, pix_juros_mes_percentual) VALUES ('c3', 'e3', 1, 0.5)`);
    const retrato = () => colunas(SCHEMA) + sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM configuracoes t`);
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
