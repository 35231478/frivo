/**
 * Contratos x Field: o SQL do nome do contrato e do "Replicar descrição" é aditivo e idempotente e bate com o schema. Com PG_TESTE_URL, roda de
 * verdade três vezes por cima de uma tabela "contratos" com linhas, que ficam iguais.
 */
import { afterAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-13_contrato_nome_replicar_descricao.sql");
const sql = readFileSync(ARQUIVO, "utf8");
const comandos = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");

describe("SQL do nome do contrato e da descrição nas OS", () => {
  it("só ADD COLUMN IF NOT EXISTS; nenhum UPDATE, DELETE, DROP ou INSERT", () => {
    expect(comandos).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|INSERT)\b/i);
    expect(comandos.match(/ADD COLUMN IF NOT EXISTS/g)).toHaveLength(2);
    expect(comandos).not.toMatch(/ADD COLUMN (?!IF NOT EXISTS)/);
  });

  it("o schema tem as mesmas colunas: o nome opcional, a chave desligada", () => {
    expect(schema).toMatch(/replicarDescricaoOs Boolean\s+@default\(false\) @map\("replicar_descricao_os"\)/);
    expect(schema.slice(schema.indexOf("model Contrato {"), schema.indexOf("model ContratoItem {"))).toMatch(/\n  nome\s+String\?\n/);
  });
});

const URL = process.env.PG_TESTE_URL;
const SCHEMA = `teste_sql_nome_contr_${process.pid}`;
const psql = (args: string[]) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();

describe.skipIf(!URL)("SQL do nome do contrato (PostgreSQL real)", () => {
  afterAll(() => { psql(["-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]); });

  it("três vezes: o nome nasce vazio, a chave desligada e as linhas de antes não mudam", () => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `CREATE SCHEMA ${SCHEMA};`]);
    psql(["-c", `CREATE TABLE "contratos" ("id" TEXT PRIMARY KEY, "numero" TEXT NOT NULL, "valor_mensal" DECIMAL(10,2));
      INSERT INTO "contratos" VALUES ('c1', 'CT-0001', 1000), ('c2', 'CT-0002', NULL);`]);
    const antes = psql(["-c", `SELECT string_agg(id || numero || COALESCE(valor_mensal::text, '-'), '|' ORDER BY id) FROM contratos`]);
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect(psql(["-c", `SELECT string_agg(id || numero || COALESCE(valor_mensal::text, '-'), '|' ORDER BY id) FROM contratos`])).toBe(antes);
    expect(psql(["-c", `SELECT string_agg(column_name || ':' || udt_name || ':' || is_nullable, ',' ORDER BY column_name) FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'contratos' AND column_name NOT IN ('id', 'numero', 'valor_mensal')`]))
      .toBe("nome:text:YES,replicar_descricao_os:bool:NO");
    expect(psql(["-c", `SELECT count(*) FROM contratos WHERE nome IS NOT NULL OR replicar_descricao_os`])).toBe("0");
  });
});
