/**
 * Anotações 02/12 (5): o SQL de produção das imagens anexadas às anotações internas
 * (prisma/sql/2027-04-04_anotacao_imagens.sql) rodado de verdade num PostgreSQL descartável — a tabela nova idêntica
 * à que o Prisma espera (colunas, índices, chaves), idempotente (3×), só aditivo e com o cascade da anotação.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-anotacao-imagens
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-04_anotacao_imagens.sql");
const SCHEMA = `teste_anot_img_sql_${process.pid}`;
const PRISMA = `teste_anot_img_sql_prisma_${process.pid}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

// O mínimo da tabela de antes (só o que a chave estrangeira usa); dados fictícios
const BASE = `
  CREATE TABLE "anotacoes_internas" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "texto" TEXT NOT NULL);
  INSERT INTO "anotacoes_internas" VALUES ('a1', 'e1', 'Faltou o total'), ('a2', 'e1', 'Botão escondido');
`;
const colunas = (schema: string, t: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ' ' || coalesce(datetime_precision::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, t: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' ORDER BY indexname`);
const chaves = (schema: string, t: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass ORDER BY conname`);

describe.skipIf(!URL)("SQL de produção: imagens anexadas às anotações internas (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª e 3ª vez: idempotente
    psql(["-f", ARQUIVO]);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  }, 180_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("a tabela nova é IDÊNTICA à que o Prisma espera: colunas, tipos, padrões, índices e chaves", () => {
    expect(colunas(SCHEMA, "anotacao_imagens")).toBe(colunas(PRISMA, "anotacao_imagens"));
    expect(indices(SCHEMA, "anotacao_imagens")).toBe(indices(PRISMA, "anotacao_imagens"));
    expect(chaves(SCHEMA, "anotacao_imagens")).toBe(chaves(PRISMA, "anotacao_imagens"));
    expect(chaves(SCHEMA, "anotacao_imagens")).toMatch(/anotacao_imagens_anotacao_id_fkey FOREIGN KEY \(anotacao_id\) REFERENCES anotacoes_internas\(id\) ON UPDATE CASCADE ON DELETE CASCADE/);
  });

  it("nasce vazia; a anotação existente fica como estava; o padrão é 'no armazenamento' (conteúdo vazio, não pendente)", () => {
    expect(sql(`SELECT count(*) FROM "anotacao_imagens"`)).toBe("0");
    expect(sql(`SELECT string_agg("id" || ':' || "texto", ',' ORDER BY "id") FROM "anotacoes_internas"`)).toBe("a1:Faltou o total,a2:Botão escondido");
    sql(`INSERT INTO "anotacao_imagens" ("id", "anotacao_id", "empresa_id", "nome", "tipo", "tamanho") VALUES ('i1', 'a1', 'e1', 'tela.jpg', 'image/jpeg', 10)`);
    expect(sql(`SELECT '[' || "conteudo" || ']|' || "arquivo_pendente" || '|' || coalesce("chave_arquivo", '-') FROM "anotacao_imagens" WHERE "id" = 'i1'`)).toBe("[]|false|-");
  });

  it("apagar a anotação apaga as imagens dela (e só dela); imagem de anotação inexistente não entra", () => {
    sql(`INSERT INTO "anotacao_imagens" ("id", "anotacao_id", "empresa_id", "nome", "tipo", "tamanho") VALUES ('i2', 'a2', 'e1', 'b.jpg', 'image/jpeg', 10)`);
    expect(() => sql(`INSERT INTO "anotacao_imagens" ("id", "anotacao_id", "empresa_id", "nome", "tipo", "tamanho") VALUES ('i9', 'nao-existe', 'e1', 'x.jpg', 'image/jpeg', 1)`)).toThrow(/anotacao_imagens_anotacao_id_fkey/);
    sql(`DELETE FROM "anotacoes_internas" WHERE "id" = 'a1'`);
    expect(sql(`SELECT string_agg("id", ',') FROM "anotacao_imagens"`)).toBe("i2");
  });

  it("é só aditivo: uma tabela nova, índices e chave com guarda, numa transação; nada de UPDATE/DELETE/DROP/ALTER TYPE", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect([...fonte.matchAll(/CREATE TABLE IF NOT EXISTS "([a-z_]+)"/g)].map((m) => m[1])).toEqual(["anotacao_imagens"]);
    expect(fonte.match(/CREATE TABLE/g)?.length).toBe(1);
    expect(fonte.match(/CREATE (?:UNIQUE )?INDEX/g)?.length).toBe(3);
    expect(fonte.match(/CREATE (?:UNIQUE )?INDEX IF NOT EXISTS/g)?.length).toBe(3);
    expect(fonte.match(/IF NOT EXISTS \(\s*SELECT 1 FROM pg_constraint/g)?.length).toBe(1);
    expect(fonte).not.toMatch(/ADD COLUMN/);
    expect(fonte.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL|RESTRICT)/g, "")).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|INSERT|perfis_acesso)\b/i);
    expect(fonte).toMatch(/^BEGIN;/m);
    expect(fonte).toMatch(/^COMMIT;/m);
  });
});
