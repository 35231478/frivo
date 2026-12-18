/**
 * O SQL de produção (prisma/sql/2027-06-18_ibscbs_dados_fiscais.sql) rodado de verdade num PostgreSQL descartável,
 * por cima de um banco igual ao de hoje (o schema atual sem as colunas novas), com os dados fiscais de uma empresa já gravados:
 *  - só acrescenta as 2 colunas de "empresa_fiscal", e nada mais;
 *  - a empresa que já existe continua igual (regime, status), com as colunas novas vazias (= ainda não informado);
 *  - é idempotente (roda três vezes sem erro);
 *  - dá exatamente as colunas que o Prisma espera (comparado com `prisma db push`).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/sql-ibscbs-dados-fiscais
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-18_ibscbs_dados_fiscais.sql");
const SCHEMA = `teste_sql_ibscbs_${process.pid}`;
const PRISMA = `teste_sql_ibscbs_p_${process.pid}`;
const NOVAS = ["ibscbs_regime_regular", "codigo_atividade_sn"];

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const pushPrisma = (schema: string) => execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
  cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}` }, stdio: "pipe",
});
const colunas = (schema: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || coalesce(numeric_precision::text, '') || ',' || coalesce(numeric_scale::text, '') || ' ' || is_nullable || ' ' || coalesce(column_default, '')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = 'empresa_fiscal' ORDER BY column_name`, schema).split("\n");

describe.skipIf(!URL)("SQL dos dados do IBS/CBS em Dados fiscais", () => {
  beforeAll(() => {
    pushPrisma(SCHEMA);
    pushPrisma(PRISMA);
    // O banco de hoje: sem as colunas novas, com os dados fiscais de uma empresa já gravados
    for (const c of NOVAS) sql(`ALTER TABLE "empresa_fiscal" DROP COLUMN "${c}"`);
    // (sem as chaves estrangeiras: só a linha dos dados fiscais interessa aqui)
    sql(`SET session_replication_role = replica; INSERT INTO "empresa_fiscal" ("id", "empresa_id", "regime_tributario", "status", "atualizado_em") VALUES ('f1', 'e1', 'SIMPLES_NACIONAL', 'ATIVO', now())`);
  }, 240_000);
  afterAll(() => {
    if (!URL) return;
    sql(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`, "public");
    sql(`DROP SCHEMA IF EXISTS "${PRISMA}" CASCADE`, "public");
  });

  it("acrescenta só as colunas novas, é idempotente e dá o que o Prisma espera", () => {
    const antes = colunas(SCHEMA);
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    const depois = colunas(SCHEMA);
    expect(depois.filter((c) => !antes.includes(c)).map((c) => c.split(" ")[0]).sort()).toEqual([...NOVAS].sort());
    expect(antes.every((c) => depois.includes(c))).toBe(true);
    expect(depois).toEqual(colunas(PRISMA));
  });

  it("a empresa que já existia continua igual, com as colunas novas vazias", () => {
    expect(sql(`SELECT regime_tributario, status, ibscbs_regime_regular IS NULL, codigo_atividade_sn IS NULL FROM "empresa_fiscal" WHERE id = 'f1'`)).toBe("SIMPLES_NACIONAL|ATIVO|t|t");
  });
});
