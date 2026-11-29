/**
 * PMOC — ocorrências automáticas: o SQL de produção (prisma/sql/2027-03-13_pmoc_ocorrencias_automaticas.sql) rodado de
 * verdade num PostgreSQL descartável, POR CIMA de uma tabela de ocorrências que já tem linhas (registradas à mão):
 *  - acrescenta só duas colunas ("vista_em" opcional; "situacao_manual" com padrão false), nenhuma outra tabela muda;
 *  - as linhas que já existem ficam como estão, sem UPDATE (a automação nunca as toca: são da origem MANUAL);
 *  - idempotente (três vezes), sem enum, sem apagar nada;
 *  - as duas colunas ficam EXATAMENTE como o Prisma espera.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-pmoc-ocorrencias-auto
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-13_pmoc_ocorrencias_automaticas.sql");
const SCHEMA = `teste_oc_auto_sql_${process.pid}`;
const PRISMA = `teste_oc_auto_sql_prisma_${process.pid}`;
const T = "pmoc_ocorrencias";

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const colunas = (schema: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${T}' ORDER BY column_name`);

/** Como está em produção (só o necessário), com uma ocorrência registrada à mão */
const BASE = `
  CREATE TABLE "${T}" ("id" TEXT PRIMARY KEY, "descricao" TEXT NOT NULL, "origem" TEXT NOT NULL DEFAULT 'MANUAL', "situacao" TEXT NOT NULL DEFAULT 'ABERTA');
  INSERT INTO "${T}" VALUES ('o1', 'Vazamento na bandeja (fictício)', 'MANUAL', 'RESOLVIDA');
`;

describe.skipIf(!URL)("SQL de produção: PMOC — ocorrências automáticas (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    psql(["-f", ARQUIVO]);
  }, 120_000);

  afterAll(() => {
    if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("duas colunas novas; a linha que já existe fica igual (vista_em vazio, situacao_manual false), sem UPDATE", () => {
    expect(sql(`SELECT string_agg(column_name, ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = '${T}'`))
      .toBe("id,descricao,origem,situacao,vista_em,situacao_manual");
    expect(sql(`SELECT concat_ws('|', "id", "descricao", "origem", "situacao", coalesce("vista_em"::text, '-'), "situacao_manual") FROM "${T}"`))
      .toBe("o1|Vazamento na bandeja (fictício)|MANUAL|RESOLVIDA|-|f");
    expect(sql(`SELECT string_agg(table_name, ',') FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`)).toBe(T);
  });

  it("idempotente: três vezes sem erro e sem mudar nada", () => {
    const antes = [colunas(SCHEMA), sql(`SELECT count(*) FROM "${T}"`)].join("\n");
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect([colunas(SCHEMA), sql(`SELECT count(*) FROM "${T}"`)].join("\n")).toBe(antes);
  });

  it("não cria enum, não apaga nem altera dado; só ADD COLUMN com guarda; dentro de uma transação", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(fonte).not.toMatch(/CREATE TYPE|ALTER TYPE|DROP |TRUNCATE|DELETE |UPDATE |ALTER COLUMN|RENAME|INSERT /);
    expect(fonte.match(/ADD COLUMN IF NOT EXISTS/g)).toHaveLength(2);
    expect([...new Set([...fonte.matchAll(/ALTER TABLE "([^"]+)"/g)].map((m) => m[1]))]).toEqual([T]);
    expect(fonte).toMatch(/^BEGIN;[\s\S]*COMMIT;\s*$/m);
  });

  it("as duas colunas ficam EXATAMENTE como o Prisma espera", () => {
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    const nova = (s: string) => colunas(s).split("\n").filter((l) => /^(vista_em|situacao_manual) /.test(l)).join("\n");
    expect(nova(SCHEMA)).toBe(nova(PRISMA));
    expect(nova(SCHEMA)).toBe(["situacao_manual boolean NO false", "vista_em timestamp without time zone YES -"].join("\n"));
  }, 180_000);
});
