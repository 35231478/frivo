/**
 * Acesso e contador, PR 1: o SQL de produção (prisma/sql/2027-06-24_dois_fatores.sql) rodado de verdade num
 * PostgreSQL: schema descartável com "usuarios" como está HOJE (com uma pessoa), roda o arquivo DUAS vezes e confere
 * as quatro colunas (tipos, nulos, padrão), que a pessoa que já existia fica sem 2FA, e que o arquivo só acrescenta
 * (nenhum UPDATE/DELETE/DROP/INSERT) e bate com o schema.prisma.
 *   PG_TESTE_URL="postgresql://..." npx vitest run tests/unit/sql-dois-fatores
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-06-24_dois_fatores.sql");
const SCHEMA = `teste_sql_dois_fatores_${process.pid}`;

describe("SQL do 2FA: só acrescenta e bate com o schema.prisma", () => {
  const texto = readFileSync(ARQUIVO, "utf8");
  const comandos = texto.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

  it("nenhum UPDATE, DELETE, DROP, INSERT, TRUNCATE ou troca de tipo; só ADD COLUMN IF NOT EXISTS dentro de BEGIN/COMMIT", () => {
    expect(comandos).not.toMatch(/\b(UPDATE|DELETE|DROP|INSERT|TRUNCATE|ALTER\s+COLUMN|RENAME)\b/i);
    expect(comandos).toMatch(/^\s*BEGIN;/m);
    expect(comandos).toMatch(/^\s*COMMIT;/m);
    const alteracoes = comandos.match(/ALTER TABLE[^;]+;/g) ?? [];
    expect(alteracoes).toHaveLength(4);
    for (const a of alteracoes) expect(a).toMatch(/^ALTER TABLE "usuarios" ADD COLUMN IF NOT EXISTS "/);
  });

  it("as colunas são as do model Usuario", () => {
    const schema = readFileSync(path.resolve(__dirname, "../../prisma/schema.prisma"), "utf8");
    const usuario = schema.slice(schema.indexOf("model Usuario {"), schema.indexOf("\n}", schema.indexOf("model Usuario {")));
    expect(usuario).toMatch(/totpSegredo\s+String\?\s+@map\("totp_segredo"\)/);
    expect(usuario).toMatch(/totpAtivadoEm\s+DateTime\?\s+@map\("totp_ativado_em"\)/);
    expect(usuario).toMatch(/totpUltimoPasso\s+Int\?\s+@map\("totp_ultimo_passo"\)/);
    expect(usuario).toMatch(/totpRecuperacao\s+String\[\]\s+@default\(\[\]\)\s+@map\("totp_recuperacao"\)/);
    for (const c of ["totp_segredo", "totp_ativado_em", "totp_ultimo_passo", "totp_recuperacao"]) expect(comandos).toContain(`"${c}"`);
  });
});

describe.skipIf(!URL)("SQL do 2FA rodado num PostgreSQL real (2 vezes)", () => {
  function psql(args: string[]) {
    return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
      env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` },
      encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
    }).trim();
  }
  const sql = (q: string) => psql(["-c", q]);

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`]);
    sql(`CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY, "email" TEXT NOT NULL, "senha" TEXT NOT NULL);
         INSERT INTO "usuarios" VALUES ('u1', 'ana@x.com', 'hash');`);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]);
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]); });

  it("cria as quatro colunas com os tipos certos; rodar 2x não quebra nem duplica", () => {
    const colunas = sql(`SELECT column_name || ':' || data_type || ':' || is_nullable FROM information_schema.columns
      WHERE table_schema = '${SCHEMA}' AND table_name = 'usuarios' AND column_name LIKE 'totp_%' ORDER BY ordinal_position`).split("\n");
    expect(colunas).toEqual([
      "totp_segredo:text:YES",
      "totp_ativado_em:timestamp without time zone:YES",
      "totp_ultimo_passo:integer:YES",
      "totp_recuperacao:ARRAY:NO",
    ]);
  });

  it("quem já existia fica sem 2FA (tudo nulo, lista vazia)", () => {
    expect(sql(`SELECT coalesce("totp_segredo", 'NULL') || '|' || coalesce("totp_ativado_em"::text, 'NULL') || '|' ||
      coalesce("totp_ultimo_passo"::text, 'NULL') || '|' || cardinality("totp_recuperacao") FROM "usuarios" WHERE "id" = 'u1'`))
      .toBe("NULL|NULL|NULL|0");
  });
});
