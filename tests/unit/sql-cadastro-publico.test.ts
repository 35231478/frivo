/**
 * Cadastro público da empresa — o SQL de produção (prisma/sql/2027-07-02_cadastro_publico.sql) rodado de verdade num
 * PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem a tabela nova):
 *  - só aditivo (leitura do arquivo): uma tabela nova e os índices dela, nada mais;
 *  - idempotente (roda 3 vezes, com linha gravada no meio);
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 * Pula a parte do banco sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-02_cadastro_publico.sql");
const SCHEMA = `teste_sql_cadastro_publico_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL do cadastro público: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("dentro de BEGIN/COMMIT; uma tabela nova, os índices dela e nenhum comando que mude o que existe", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    expect(corpo).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|ALTER|RENAME|INSERT|CREATE TYPE)\b/i);
    expect([...corpo.matchAll(/CREATE TABLE IF NOT EXISTS "(\w+)"/g)].map((m) => m[1])).toEqual(["cadastros_publicos"]);
    for (const l of corpo.split("\n").filter((x) => /CREATE (UNIQUE )?INDEX/.test(x))) expect(l).toMatch(/IF NOT EXISTS .* ON "cadastros_publicos"/);
  });
});

describe.skipIf(!URL)("SQL do cadastro público (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    sql(`DROP TABLE "cadastros_publicos"`); // produção HOJE: sem a tabela nova
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("roda 3 vezes sem erro e sem desfazer o que foi gravado no meio", () => {
    rodar();
    sql(`INSERT INTO "cadastros_publicos" ("id","cnpj","razao_social","email_empresa","nome","email","plano_id","token_hash","expira_em","aceite_termos_em")
         VALUES ('c1','11222333000181','X','x@x.exemplo','Y','y@x.exemplo','p1','h1',now(),now())`);
    rodar();
    rodar();
    expect(sql(`SELECT count(*) FROM "cadastros_publicos"`)).toBe("1");
    expect(sql(`SELECT confirmado_em IS NULL AND empresa_id IS NULL AND criado_em IS NOT NULL FROM "cadastros_publicos"`)).toBe("t");
    expect(() => sql(`INSERT INTO "cadastros_publicos" ("id","cnpj","razao_social","email_empresa","nome","email","plano_id","token_hash","expira_em","aceite_termos_em")
         VALUES ('c2','11222333000181','X','x@x.exemplo','Y','y@x.exemplo','p1','h1',now(),now())`)).toThrow(); // token único
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", () => {
    const diff = execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
