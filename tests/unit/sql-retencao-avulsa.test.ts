/**
 * O SQL de produção (prisma/sql/2027-06-13_retencao_receita_avulsa.sql) rodado de verdade num PostgreSQL descartável,
 * por cima de um banco igual ao de hoje (o schema atual sem as colunas novas), com uma conta a receber já gravada:
 *  - só acrescenta as 8 colunas de "contas_receber", e nada mais;
 *  - a conta que já existe continua igual (valor), com as colunas novas vazias e valor_retencoes = 0;
 *  - é idempotente (roda três vezes sem erro);
 *  - dá exatamente as colunas que o Prisma espera (comparado com `prisma db push`).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/sql-retencao-avulsa
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-13_retencao_receita_avulsa.sql");
const SCHEMA = `teste_sql_ret_av_${process.pid}`;
const PRISMA = `teste_sql_ret_av_p_${process.pid}`;
const NOVAS = ["ret_iss_aliquota", "ret_ir_aliquota", "ret_pis_aliquota", "ret_cofins_aliquota", "ret_csll_aliquota", "ret_inss_aliquota", "valor_retencoes", "valor_bruto"];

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
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = 'contas_receber' ORDER BY column_name`, schema).split("\n");

describe.skipIf(!URL)("SQL da retenção na receita avulsa", () => {
  beforeAll(() => {
    pushPrisma(SCHEMA);
    pushPrisma(PRISMA);
    // O banco de hoje: sem as colunas novas, com uma conta já gravada
    for (const c of NOVAS) sql(`ALTER TABLE "contas_receber" DROP COLUMN "${c}"`);
    // (sem as chaves estrangeiras: só a linha da conta interessa aqui)
    sql(`SET session_replication_role = replica; INSERT INTO "contas_receber" ("id", "empresa_id", "cliente_id", "numero", "descricao", "valor", "atualizado_em") VALUES ('cr1', 'e1', 'c1', 'CR-1', 'Antiga', 123.45, now())`);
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

  it("a conta que já existia continua igual, com as colunas novas vazias", () => {
    expect(sql(`SELECT valor, valor_retencoes, valor_bruto IS NULL, ret_ir_aliquota IS NULL FROM "contas_receber" WHERE id = 'cr1'`)).toBe("123.45|0.00|t|t");
  });
});
