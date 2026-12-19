/**
 * O SQL de produção (prisma/sql/2027-06-18_ibscbs_classificacao_servico.sql) rodado de verdade num PostgreSQL
 * descartável, por cima de um banco igual ao de hoje (sem as colunas novas), com um serviço e os dados fiscais já gravados:
 *  - só acrescenta as 2 colunas de "servicos" e as 2 de "empresa_fiscal", e nada mais;
 *  - o que já existe continua igual, com as colunas novas vazias (= usa o padrão da empresa / sem padrão);
 *  - é idempotente (roda três vezes sem erro);
 *  - dá exatamente as colunas que o Prisma espera (comparado com `prisma db push`).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/sql-ibscbs-classificacao
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { readFileSync } from "node:fs";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-18_ibscbs_classificacao_servico.sql");
const SCHEMA = `teste_sql_ibscbs_cl_${process.pid}`;
const PRISMA = `teste_sql_ibscbs_cl_p_${process.pid}`;
const NOVAS: Record<string, string[]> = {
  servicos: ["ibscbs_class_trib", "ibscbs_ind_op"],
  empresa_fiscal: ["ibscbs_class_trib_padrao", "ibscbs_ind_op_padrao"],
};

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const pushPrisma = (schema: string) => execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
  cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}` }, stdio: "pipe",
});
const colunas = (schema: string, tabela: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || coalesce(character_maximum_length::text, '') || ' ' || is_nullable || ' ' || coalesce(column_default, '')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ORDER BY column_name`, schema).split("\n");

describe.skipIf(!URL)("SQL da classificação do IBS/CBS (serviço e padrão da empresa)", () => {
  beforeAll(() => {
    pushPrisma(SCHEMA);
    pushPrisma(PRISMA);
    // O banco de hoje: sem as colunas novas, com um serviço e os dados fiscais já gravados
    for (const [t, cs] of Object.entries(NOVAS)) for (const c of cs) sql(`ALTER TABLE "${t}" DROP COLUMN "${c}"`);
    sql(`SET session_replication_role = replica;
      INSERT INTO "servicos" ("id", "empresa_id", "nome") VALUES ('s1', 'e1', 'Limpeza de split');
      INSERT INTO "empresa_fiscal" ("id", "empresa_id", "atualizado_em") VALUES ('f1', 'e1', now())`);
  }, 240_000);
  afterAll(() => {
    if (!URL) return;
    sql(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`, "public");
    sql(`DROP SCHEMA IF EXISTS "${PRISMA}" CASCADE`, "public");
  });

  it("acrescenta só as colunas novas, é idempotente e dá o que o Prisma espera", () => {
    const antes = Object.fromEntries(Object.keys(NOVAS).map((t) => [t, colunas(SCHEMA, t)]));
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    for (const t of Object.keys(NOVAS)) {
      const depois = colunas(SCHEMA, t);
      expect(depois.filter((c) => !antes[t].includes(c)).map((c) => c.split(" ")[0]).sort()).toEqual([...NOVAS[t]].sort());
      expect(antes[t].every((c) => depois.includes(c))).toBe(true);
      expect(depois).toEqual(colunas(PRISMA, t));
    }
  });

  it("o serviço e os dados fiscais que já existiam continuam iguais, com as colunas novas vazias", () => {
    expect(sql(`SELECT nome, ibscbs_class_trib IS NULL, ibscbs_ind_op IS NULL FROM "servicos" WHERE id = 's1'`)).toBe("Limpeza de split|t|t");
    expect(sql(`SELECT ibscbs_class_trib_padrao IS NULL, ibscbs_ind_op_padrao IS NULL FROM "empresa_fiscal" WHERE id = 'f1'`)).toBe("t|t");
  });

  it("o arquivo só tem ADD COLUMN IF NOT EXISTS (nada de DROP, UPDATE ou ALTER TYPE)", () => {
    const comandos = readFileSync(ARQUIVO, "utf8").split("\n").filter((l: string) => l.trim() && !l.startsWith("--"));
    expect(comandos.length).toBe(4);
    for (const l of comandos) expect(l).toMatch(/^ALTER TABLE "(servicos|empresa_fiscal)" ADD COLUMN IF NOT EXISTS "[a-z_]+" VARCHAR\(6\);$/);
  });
});
