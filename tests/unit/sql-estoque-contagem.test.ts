/**
 * ESTOQUE-CONTAGEM — o SQL de produção (prisma/sql/2027-03-26_estoque_contagem.sql) rodado de verdade num PostgreSQL
 * descartável: cria DUAS tabelas, é idempotente (roda duas vezes), não mexe em mais nada, e o resultado é EXATAMENTE o
 * que o Prisma espera (comparado com o schema.prisma aplicado por `prisma db push`).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-estoque-contagem
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-26_estoque_contagem.sql");
const INVENTARIO = path.join(RAIZ, "prisma/sql/2027-07-11_inventario_descricao_data.sql");
const SCHEMA = `teste_sql_contagem_${process.pid}`;
const PRISMA = `teste_sql_contagem_prisma_${process.pid}`;
const TABELAS = ["contagens_estoque", "contagem_estoque_itens"];

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const colunas = (schema: string, t: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ',' || coalesce(numeric_scale::text, '-') || ' ' || coalesce(datetime_precision::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' ORDER BY column_name`, schema);
const indices = (schema: string, t: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' ORDER BY indexname`, schema);
const chaves = (schema: string, t: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass ORDER BY conname`, schema);

describe.skipIf(!URL)("SQL de produção: contagem de estoque (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`]);
    // Só as tabelas que as chaves estrangeiras apontam (como existem em produção)
    sql(`CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY); CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY); CREATE TABLE "produtos" ("id" TEXT PRIMARY KEY);
      INSERT INTO "empresas" VALUES ('e1'); INSERT INTO "usuarios" VALUES ('u1'); INSERT INTO "produtos" VALUES ('p1'), ('p2');`);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª vez: idempotente
    // A coluna que veio depois (Frente F, 2027-06-29: de onde veio a contagem), a mesma linha do SQL dela
    const frenteF = fs.readFileSync(path.join(RAIZ, "prisma/sql/2027-06-29_compras_estoque_frente_f.sql"), "utf8")
      .split("\n").filter((l) => l.startsWith('ALTER TABLE "contagens_estoque" ADD COLUMN IF NOT EXISTS'));
    expect(frenteF).toEqual(['ALTER TABLE "contagens_estoque" ADD COLUMN IF NOT EXISTS "origem" TEXT;']);
    sql(frenteF.join("\n"));
    // Descrição, data e aprovação (2027-07-11), duas vezes: idempotente
    sql(`CREATE TABLE "configuracoes" ("id" TEXT PRIMARY KEY); INSERT INTO "configuracoes" VALUES ('k1');`);
    psql(["-f", INVENTARIO]); psql(["-f", INVENTARIO]);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  }, 180_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`]); });

  it("as tabelas são IDÊNTICAS às que o Prisma espera: colunas, tipos, precisão, padrões, índices e chaves", () => {
    for (const t of TABELAS) {
      expect(colunas(SCHEMA, t), t).toBe(colunas(PRISMA, t));
      expect(indices(SCHEMA, t), t).toBe(indices(PRISMA, t));
      expect(chaves(SCHEMA, t), t).toBe(chaves(PRISMA, t));
    }
    expect(colunas(SCHEMA, "contagens_estoque").split("\n")).toHaveLength(22);
    expect(colunas(SCHEMA, "contagem_estoque_itens").split("\n")).toHaveLength(17);
  });

  it("um produto por contagem; apagar a contagem leva os itens; o usuário que conta e o produto não são apagados com contagem", () => {
    sql(`INSERT INTO "contagens_estoque" ("id", "empresa_id", "numero", "responsavel_id", "atualizado_em") VALUES ('c1', 'e1', 1, 'u1', now())`);
    sql(`INSERT INTO "contagem_estoque_itens" ("id", "empresa_id", "contagem_id", "produto_id", "atualizado_em") VALUES ('i1', 'e1', 'c1', 'p1', now())`);
    expect(() => sql(`INSERT INTO "contagem_estoque_itens" ("id", "empresa_id", "contagem_id", "produto_id", "atualizado_em") VALUES ('i2', 'e1', 'c1', 'p1', now())`)).toThrow();
    expect(sql(`SELECT "situacao" || '|' || "local_tipo" FROM "contagens_estoque" WHERE "id" = 'c1'`)).toBe("ABERTA|ALMOXARIFADO");
    expect(sql(`SELECT "situacao" || '|' || "incluido" || '|' || "recontagens" || '|' || coalesce("quantidade"::text, '-') FROM "contagem_estoque_itens" WHERE "id" = 'i1'`)).toBe("PENDENTE|false|0|-");
    expect(() => sql(`DELETE FROM "produtos" WHERE "id" = 'p1'`)).toThrow();
    expect(() => sql(`DELETE FROM "usuarios" WHERE "id" = 'u1'`)).toThrow();
    sql(`DELETE FROM "contagens_estoque" WHERE "id" = 'c1'`);
    expect(sql(`SELECT count(*) FROM "contagem_estoque_itens"`)).toBe("0");
  });

  it("é só aditivo: duas tabelas novas, numa transação, sem DROP/DELETE/UPDATE/TRUNCATE/ALTER COLUMN, sem coluna em tabela existente", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(fonte.match(/CREATE TABLE IF NOT EXISTS/g)).toHaveLength(2);
    expect(fonte).not.toMatch(/ADD COLUMN/);
    expect(fonte).toMatch(/BEGIN;[\s\S]*COMMIT;/);
    expect(fonte.replace(/ON DELETE (CASCADE|RESTRICT) ON UPDATE CASCADE/g, "")).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|ALTER COLUMN)\b/i);
    expect([...new Set([...fonte.matchAll(/ALTER TABLE "([a-z_]+)"/g)].map((m) => m[1]))].sort()).toEqual([...TABELAS].sort());
  });

  it("descrição, data e aprovação do inventário: só colunas novas; a aprovação nasce desligada nas empresas que já existem", () => {
    expect(sql(`SELECT "aprovar_inventario" FROM "configuracoes" WHERE "id" = 'k1'`)).toBe("f");
    const fonte = fs.readFileSync(INVENTARIO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(fonte.match(/ADD COLUMN IF NOT EXISTS/g)).toHaveLength(3);
    expect(fonte).toMatch(/BEGIN;[\s\S]*COMMIT;/);
    expect(fonte).not.toMatch(/\b(DROP|DELETE|UPDATE|INSERT|TRUNCATE|ALTER COLUMN|RENAME)\b/i);
  });
});
