/**
 * Notificações do colaborador definidas pela gestão — o SQL de produção (prisma/sql/2027-02-23_app_push_regras.sql)
 * rodado de verdade num PostgreSQL descartável: UMA coluna nova, nula, em "configuracoes"; idempotente (roda 3×); só
 * aditivo (nenhum UPDATE: as empresas existentes ficam com a coluna NULA, que o código lê como o padrão); idêntica ao
 * que o Prisma espera (comparada com `prisma db push`).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-app-push-regras
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { lerRegrasApp, REGRAS_PADRAO } from "@/lib/push/regras-app";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-02-23_app_push_regras.sql");
const SCHEMA = `teste_push_regras_${process.pid}`;
const PRISMA = `teste_push_regras_prisma_${process.pid}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const coluna = (schema: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = 'configuracoes' AND column_name = 'app_push_regras'`);

describe.skipIf(!URL)("SQL de produção: a regra das notificações do app (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`]);
    sql(`CREATE TABLE "configuracoes" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL); INSERT INTO "configuracoes" VALUES ('c1', 'e1'), ('c2', 'e2');`);
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  }, 180_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`]); });

  it("a coluna é idêntica à do Prisma (jsonb, nula, sem padrão)", () => {
    expect(coluna(SCHEMA)).toBe("app_push_regras jsonb YES -");
    expect(coluna(SCHEMA)).toBe(coluna(PRISMA));
  });

  it("as empresas existentes ficam NULAS (nenhum UPDATE) — e o código lê nulo como o padrão", () => {
    expect(sql(`SELECT string_agg(coalesce(app_push_regras::text, 'NULA'), ',' ORDER BY id) FROM configuracoes`)).toBe("NULA,NULA");
    expect(lerRegrasApp(null)).toEqual(REGRAS_PADRAO);
    const texto = fs.readFileSync(ARQUIVO, "utf8").replace(/--.*$/gm, "");
    expect(texto).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|RENAME|DEFAULT)\b/i);
    expect(texto.match(/ALTER TABLE/g)).toHaveLength(1);
  });

  it("grava e lê a regra (jsonb)", () => {
    sql(`UPDATE configuracoes SET app_push_regras = '{"OS_NOVA":"DESLIGADO"}' WHERE id = 'c1'`);
    expect(sql(`SELECT app_push_regras->>'OS_NOVA' FROM configuracoes WHERE id = 'c1'`)).toBe("DESLIGADO");
  });
});
