/**
 * D-29: o SQL da coluna "conteudo" rodado num PostgreSQL descartável, por cima de uma aprovação que já existe.
 *   PG_TESTE_URL=... npx vitest run tests/unit/sql-pmoc-aprovacao-conteudo.test.ts
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-07-06_pmoc_aprovacao_conteudo.sql");
const SCHEMA = `teste_aprovacao_conteudo_${process.pid}`;
const psql = (args: string[]) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8",
}).trim();

it("o SQL só acrescenta: nada de apagar, renomear ou mudar tipo", () => {
  const sql = fs.readFileSync(ARQUIVO, "utf8").replace(/--.*$/gm, "");
  expect(sql).not.toMatch(/\b(DROP|RENAME|DELETE|UPDATE|TRUNCATE|ALTER COLUMN)\b/i);
  expect(sql.trim().split(";").filter((x) => x.trim())).toHaveLength(1);
});

describe.skipIf(!URL)("no PostgreSQL", () => {
  beforeAll(() => {
    psql(["-c", `CREATE SCHEMA "${SCHEMA}"`]);
    psql(["-c", `CREATE TABLE "pmoc_aprovacoes_mes" ("id" TEXT PRIMARY KEY, "mes" TEXT NOT NULL); INSERT INTO "pmoc_aprovacoes_mes" VALUES ('a1', '2027-02');`]);
  });
  afterAll(() => { psql(["-c", `DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`]); });
  it("roda três vezes; a aprovação que existia fica como estava, com o conteúdo vazio", () => {
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect(psql(["-c", `SELECT "id", "mes", "conteudo" IS NULL FROM "pmoc_aprovacoes_mes"`])).toBe("a1|2027-02|t");
    expect(psql(["-c", `SELECT data_type, is_nullable FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND column_name = 'conteudo'`])).toBe("jsonb|YES");
  });
});
