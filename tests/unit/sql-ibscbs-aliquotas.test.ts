/**
 * O SQL de produção (prisma/sql/2027-06-20_ibscbs_aliquotas.sql) rodado de verdade num PostgreSQL
 * descartável, por cima de um banco igual ao de hoje (sem as colunas novas), com uma nota já emitida:
 *  - só acrescenta as 3 colunas de alíquota em "empresa_fiscal" e em "notas_fiscais", e nada mais;
 *  - os dados fiscais e a nota que já existem continuam iguais, com as colunas novas vazias;
 *  - é idempotente (roda três vezes sem erro);
 *  - dá exatamente as colunas que o Prisma espera (comparado com `prisma db push`).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/sql-ibscbs-aliquotas
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { readFileSync } from "node:fs";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-20_ibscbs_aliquotas.sql");
const SCHEMA = `teste_sql_ibscbs_aliq_${process.pid}`;
const PRISMA = `teste_sql_ibscbs_aliq_p_${process.pid}`;
const ALIQUOTAS = ["ibs_aliquota_uf", "ibs_aliquota_mun", "cbs_aliquota"];
const NOVAS: Record<string, string[]> = { empresa_fiscal: ALIQUOTAS, notas_fiscais: ALIQUOTAS };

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

describe.skipIf(!URL)("SQL das alíquotas do IBS e da CBS", () => {
  beforeAll(() => {
    pushPrisma(SCHEMA);
    pushPrisma(PRISMA);
    // O banco de hoje: sem as colunas novas, com um serviço e os dados fiscais já gravados
    for (const [t, cs] of Object.entries(NOVAS)) for (const c of cs) sql(`ALTER TABLE "${t}" DROP COLUMN "${c}"`);
    sql(`SET session_replication_role = replica;
      INSERT INTO "empresa_fiscal" ("id", "empresa_id", "regime_tributario", "atualizado_em") VALUES ('f1', 'e1', 'LUCRO_PRESUMIDO', now());
      INSERT INTO "notas_fiscais" ("id", "empresa_id", "cliente_id", "origem", "ambiente", "grupo", "valor_servicos", "discriminacao", "tomador_cpf_cnpj", "tomador_nome", "atualizado_em")
        VALUES ('n1', 'e1', 'c1', 'MEDICAO', 'PRODUCAO', 'g', 300, 'Manutenção', '11222333000181', 'Cliente', now())`);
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

  it("os dados fiscais e a nota que já existiam continuam iguais, com as alíquotas vazias (sem valores de IBS/CBS)", () => {
    expect(sql(`SELECT regime_tributario, ibs_aliquota_uf IS NULL, ibs_aliquota_mun IS NULL, cbs_aliquota IS NULL FROM "empresa_fiscal" WHERE id = 'f1'`)).toBe("LUCRO_PRESUMIDO|t|t|t");
    expect(sql(`SELECT valor_servicos, discriminacao, ibs_aliquota_uf IS NULL, ibs_aliquota_mun IS NULL, cbs_aliquota IS NULL FROM "notas_fiscais" WHERE id = 'n1'`)).toBe("300.00|Manutenção|t|t|t");
  });

  it("guarda a alíquota com 4 casas (0,05% e 0,9% exatos)", () => {
    sql(`UPDATE "empresa_fiscal" SET ibs_aliquota_uf = 0.05, cbs_aliquota = 0.9 WHERE id = 'f1'`);
    expect(sql(`SELECT ibs_aliquota_uf, cbs_aliquota FROM "empresa_fiscal" WHERE id = 'f1'`)).toBe("0.0500|0.9000");
  });

  it("o arquivo só tem ADD COLUMN IF NOT EXISTS (nada de DROP, UPDATE ou ALTER TYPE)", () => {
    const comandos = readFileSync(ARQUIVO, "utf8").split("\n").filter((l: string) => l.trim() && !l.startsWith("--"));
    expect(comandos.length).toBe(6);
    for (const l of comandos) expect(l).toMatch(/^ALTER TABLE "(empresa_fiscal|notas_fiscais)" ADD COLUMN IF NOT EXISTS "[a-z_]+" DECIMAL\(6,4\);$/);
  });
});
