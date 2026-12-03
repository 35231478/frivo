/**
 * QR CODES (anotações de 02/12) — o SQL de produção (prisma/sql/2027-04-01_qrcodes_cancelar.sql) rodado de verdade num
 * PostgreSQL descartável, POR CIMA de uma tabela de etiquetas com linhas: dez colunas novas, todas NULL nas linhas que
 * já existiam (nenhum UPDATE); idempotente (três vezes); só ADD COLUMN com guarda; igual ao que o Prisma espera.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-qrcodes-cancelar
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-01_qrcodes_cancelar.sql");
const SCHEMA = `teste_sql_qr_cancelar_${process.pid}`;
const PRISMA = `teste_sql_qr_cancelar_prisma_${process.pid}`;
const T = "qrcodes";
const NOVAS = [
  "inativado_em", "inativado_por_id", "inativado_por_nome", "inativacao_motivo",
  "cancelado_em", "cancelado_por_id", "cancelado_por_nome", "cancelamento_motivo", "cancelado_equipamento_id", "cancelado_equipamento_nome",
];
const lista = NOVAS.map((c) => `'${c}'`).join(",");

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const colunasNovas = (schema: string) => sql(`SELECT string_agg(column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-'), ', ' ORDER BY column_name)
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${T}' AND column_name IN (${lista})`, schema);
const resto = (schema: string) => sql(`SELECT string_agg(column_name || ':' || data_type, ',' ORDER BY column_name)
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${T}' AND column_name NOT IN (${lista})`, schema);

describe.skipIf(!URL)("SQL de produção: inativar com motivo e cancelar etiqueta QR (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    // A BASE mínima: a tabela que o SQL toca, como está hoje em produção, com linhas (dados fictícios)
    sql(`
      CREATE TABLE "${T}" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "codigo" TEXT NOT NULL, "equipamento_id" TEXT, "token_publico" TEXT NOT NULL,
        "ativo" BOOLEAN NOT NULL DEFAULT true, "criado_em" TIMESTAMP(3) NOT NULL DEFAULT now(), "atualizado_em" TIMESTAMP(3) NOT NULL);
      INSERT INTO "${T}" ("id", "empresa_id", "codigo", "equipamento_id", "token_publico", "ativo", "atualizado_em") VALUES
        ('q1', 'e1', 'QR-1', 'eq1', 'tok-1', true, now()),
        ('q2', 'e1', 'QR-2', NULL, 'tok-2', false, now()),
        ('q9', 'e2', 'QR-1', 'eq9', 'tok-9', true, now());
    `);
    psql(["-f", ARQUIVO]);
  }, 120_000);
  afterAll(() => { if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("dez colunas novas, NULL em toda linha que já existia (sem UPDATE); o que já havia fica igual; idempotente (três vezes)", () => {
    expect(sql(`SELECT count(*) FROM "${T}" WHERE ${NOVAS.map((c) => `"${c}" IS NULL`).join(" AND ")}`)).toBe("3");
    expect(sql(`SELECT string_agg("id" || '=' || "ativo" || '/' || coalesce("equipamento_id", '-'), ',' ORDER BY "id") FROM "${T}"`)).toBe("q1=true/eq1,q2=false/-,q9=true/eq9");
    const antes = [colunasNovas(SCHEMA), resto(SCHEMA)];
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect([colunasNovas(SCHEMA), resto(SCHEMA)]).toEqual(antes);
    expect(colunasNovas(SCHEMA).split(", ")).toHaveLength(10);
    expect(colunasNovas(SCHEMA)).not.toContain(" NO "); // todas anuláveis
  });

  it("aditivo: só ADD COLUMN IF NOT EXISTS, numa transação, só em qrcodes; nada de DROP/UPDATE/FK/índice", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(fonte).not.toMatch(/CREATE TYPE|ALTER TYPE|DROP |TRUNCATE|DELETE |UPDATE |ALTER COLUMN|RENAME|INSERT |REFERENCES|CREATE (UNIQUE )?INDEX/);
    expect(fonte.match(/ADD COLUMN IF NOT EXISTS/g)).toHaveLength(10);
    expect(fonte.match(/ADD COLUMN/g)).toHaveLength(10);
    expect([...new Set([...fonte.matchAll(/ALTER TABLE "([^"]+)"/g)].map((m) => m[1]))]).toEqual([T]);
    expect(fonte).toMatch(/^BEGIN;[\s\S]*COMMIT;\s*$/m);
    const cabecalho = fs.readFileSync(ARQUIVO, "utf8");
    expect(cabecalho).toContain("ADITIVO e IDEMPOTENTE");
    expect(cabecalho).toContain('psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-04-01_qrcodes_cancelar.sql');
  });

  it("as colunas ficam EXATAMENTE como o Prisma espera (prisma db push)", () => {
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    expect(colunasNovas(SCHEMA)).toBe(colunasNovas(PRISMA));
    // e a parte que já existia continua batendo com o Prisma (o SQL não mexeu nela)
    expect(resto(SCHEMA)).toBe(resto(PRISMA));
  }, 180_000);
});
