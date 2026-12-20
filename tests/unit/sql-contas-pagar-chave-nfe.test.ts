/**
 * O SQL de produção (prisma/sql/2027-06-21_contas_pagar_chave_nfe.sql) rodado de verdade num PostgreSQL descartável,
 * por cima de um banco igual ao de hoje (sem a coluna nem o índice), com uma conta a pagar já gravada:
 *  - só acrescenta a coluna "chave_nfe" e o índice (empresa_id, chave_nfe), e nada mais;
 *  - a conta que já existia continua igual, com a coluna nova vazia (nenhum dado antigo preenchido);
 *  - é idempotente (roda três vezes sem erro);
 *  - dá exatamente a coluna e o índice que o Prisma espera (comparado com `prisma db push`).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/sql-contas-pagar-chave-nfe
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { readFileSync } from "node:fs";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-21_contas_pagar_chave_nfe.sql");
const SCHEMA = `teste_sql_chave_nfe_${process.pid}`;
const PRISMA = `teste_sql_chave_nfe_p_${process.pid}`;
const INDICE = "contas_pagar_empresa_id_chave_nfe_idx";

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const pushPrisma = (schema: string) => execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
  cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}` }, stdio: "pipe",
});
const colunas = (schema: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || coalesce(character_maximum_length::text, '') || ' ' || is_nullable || ' ' || coalesce(column_default, '')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = 'contas_pagar' ORDER BY column_name`, schema).split("\n");
const indices = (schema: string) => sql(`SELECT indexname || ' ' || replace(indexdef, '${schema}.', '') FROM pg_indexes
  WHERE schemaname = '${schema}' AND tablename = 'contas_pagar' ORDER BY indexname`, schema).split("\n");

describe.skipIf(!URL)("SQL da chave da NF-e na conta a pagar (contas_pagar.chave_nfe)", () => {
  beforeAll(() => {
    pushPrisma(SCHEMA);
    pushPrisma(PRISMA);
    // O banco de hoje: sem o índice e sem a coluna, com uma conta a pagar já gravada
    sql(`DROP INDEX "${INDICE}"; ALTER TABLE "contas_pagar" DROP COLUMN "chave_nfe"`);
    sql(`SET session_replication_role = replica;
      INSERT INTO "contas_pagar" ("id", "empresa_id", "numero", "fornecedor", "descricao", "valor_total", "saldo_restante", "data_vencimento", "atualizado_em")
      VALUES ('cp1', 'e1', 'CP-0001', 'Imobiliária Centro', 'Aluguel do galpão', 2500, 2500, '2026-12-10', now())`);
  }, 240_000);
  afterAll(() => {
    if (!URL) return;
    sql(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`, "public");
    sql(`DROP SCHEMA IF EXISTS "${PRISMA}" CASCADE`, "public");
  });

  it("acrescenta só a coluna e o índice, é idempotente e dá o que o Prisma espera", () => {
    const antesCol = colunas(SCHEMA);
    const antesIdx = indices(SCHEMA);
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    const depoisCol = colunas(SCHEMA);
    expect(depoisCol.filter((c) => !antesCol.includes(c))).toEqual(["chave_nfe character varying 44 YES "]);
    expect(antesCol.every((c) => depoisCol.includes(c))).toBe(true);
    expect(depoisCol).toEqual(colunas(PRISMA));
    const depoisIdx = indices(SCHEMA);
    expect(depoisIdx.filter((c) => !antesIdx.includes(c)).map((c) => c.split(" ")[0])).toEqual([INDICE]);
    expect(depoisIdx).toEqual(indices(PRISMA));
  });

  it("a conta que já existia continua igual, com a chave vazia (nada de dado antigo preenchido)", () => {
    expect(sql(`SELECT descricao, valor_total, chave_nfe IS NULL FROM "contas_pagar" WHERE id = 'cp1'`)).toBe("Aluguel do galpão|2500.00|t");
  });

  it("o arquivo só tem ADD COLUMN IF NOT EXISTS e CREATE INDEX IF NOT EXISTS (nada de DROP, UPDATE ou UNIQUE)", () => {
    const comandos = readFileSync(ARQUIVO, "utf8").split("\n").filter((l: string) => l.trim() && !l.startsWith("--"));
    expect(comandos).toEqual([
      "BEGIN;",
      'ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "chave_nfe" VARCHAR(44);',
      `CREATE INDEX IF NOT EXISTS "${INDICE}" ON "contas_pagar" ("empresa_id", "chave_nfe");`,
      "COMMIT;",
    ]);
  });
});
