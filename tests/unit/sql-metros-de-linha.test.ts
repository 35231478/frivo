/**
 * ESTOQUE-CONTAGEM (parte 3) — o SQL de produção (prisma/sql/2027-03-28_metros_de_linha.sql) rodado de verdade num
 * PostgreSQL descartável, por cima das seis tabelas com linhas: só colunas novas (as booleanas false nas linhas que já
 * existem, as outras vazias), idempotente, e igual ao que o Prisma espera.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-metros-de-linha
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-28_metros_de_linha.sql");
const SCHEMA = `teste_sql_metros_${process.pid}`;
const PRISMA = `teste_sql_metros_prisma_${process.pid}`;
const NOVAS: Record<string, string[]> = {
  kits_material: ["comprimento_padrao", "valor_metro_adicional"],
  kit_material_itens: ["escala_comprimento", "arredonda_cima"],
  orcamento_servicos: ["metros_linha", "metros_padrao", "valor_metro_adicional"],
  orcamento_materiais: ["escala_comprimento", "arredonda_cima", "quantidade_por_metro", "alterado_mao"],
  os_itens_orcamento: ["metros_linha", "metros_padrao", "valor_metro_adicional"],
  os_materiais: ["escala_comprimento", "arredonda_cima", "quantidade_por_metro", "alterado_mao"],
};

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const colunas = (schema: string) => Object.entries(NOVAS).map(([t, cs]) => sql(`SELECT table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ',' || coalesce(numeric_scale::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' AND column_name IN (${cs.map((c) => `'${c}'`).join(",")}) ORDER BY column_name`, schema)).join("\n");

describe.skipIf(!URL)("SQL de produção: metros de linha (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    // As seis tabelas como existem em produção (só o necessário), cada uma com uma linha
    sql(Object.keys(NOVAS).map((t) => `CREATE TABLE "${t}" ("id" TEXT PRIMARY KEY); INSERT INTO "${t}" VALUES ('x1');`).join("\n"));
    psql(["-f", ARQUIVO]);
  }, 120_000);
  afterAll(() => { if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("as linhas que já existem ficam como sempre (booleanas false, o resto vazio); idempotente (três vezes)", () => {
    expect(sql(`SELECT concat_ws('|', "escala_comprimento", "arredonda_cima", coalesce("quantidade_por_metro"::text, '-'), "alterado_mao") FROM "orcamento_materiais"`)).toBe("f|f|-|f");
    expect(sql(`SELECT concat_ws('|', coalesce("metros_linha"::text, '-'), coalesce("metros_padrao"::text, '-'), coalesce("valor_metro_adicional"::text, '-')) FROM "os_itens_orcamento"`)).toBe("-|-|-");
    expect(sql(`SELECT concat_ws('|', coalesce("comprimento_padrao"::text, '-'), "id") FROM "kits_material"`)).toBe("-|x1");
    const antes = colunas(SCHEMA);
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect(colunas(SCHEMA)).toBe(antes);
  });

  it("só ADD COLUMN com guarda, numa transação, só nas seis tabelas; sem UPDATE/DELETE/DROP/enum", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(fonte).not.toMatch(/CREATE TYPE|ALTER TYPE|DROP |TRUNCATE|DELETE |UPDATE |ALTER COLUMN|RENAME|INSERT |CREATE TABLE/);
    expect(fonte.match(/ADD COLUMN IF NOT EXISTS/g)).toHaveLength(18);
    expect([...new Set([...fonte.matchAll(/ALTER TABLE "([^"]+)"/g)].map((m) => m[1]))].sort()).toEqual(Object.keys(NOVAS).sort());
    expect(fonte).toMatch(/^BEGIN;[\s\S]*COMMIT;\s*$/m);
  });

  it("as dezoito colunas ficam EXATAMENTE como o Prisma espera", () => {
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    expect(colunas(SCHEMA)).toBe(colunas(PRISMA));
    expect(colunas(SCHEMA).split("\n")).toHaveLength(18);
  }, 180_000);
});
