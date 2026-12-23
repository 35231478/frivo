/**
 * D5: o SQL da multa de rescisão do contrato é aditivo e idempotente e bate com o schema. Com PG_TESTE_URL, roda de
 * verdade três vezes por cima de uma tabela "contratos" com linhas, que ficam iguais.
 */
import { afterAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-03_contrato_multa_rescisao.sql");
const sql = readFileSync(ARQUIVO, "utf8");
const comandos = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");

describe("SQL da multa de rescisão do contrato", () => {
  it("só ADD COLUMN IF NOT EXISTS; nenhum UPDATE, DELETE, DROP ou INSERT", () => {
    expect(comandos).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|INSERT)\b/i);
    expect(comandos).toContain(`ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "multa_rescisao_tipo" "TipoDesconto";`);
    expect(comandos).toContain(`ALTER TABLE "contratos" ADD COLUMN IF NOT EXISTS "multa_rescisao" DECIMAL(12,2);`);
  });

  it("o schema tem as mesmas colunas, opcionais", () => {
    expect(schema).toMatch(/multaRescisaoTipo\s+TipoDesconto\?\s+@map\("multa_rescisao_tipo"\)/);
    expect(schema).toMatch(/multaRescisao\s+Decimal\?\s+@map\("multa_rescisao"\) @db\.Decimal\(12, 2\)/);
  });
});

const URL = process.env.PG_TESTE_URL;
const SCHEMA = `teste_sql_multa_resc_${process.pid}`;
const psql = (args: string[]) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();

describe.skipIf(!URL)("SQL da multa de rescisão (PostgreSQL real)", () => {
  afterAll(() => { psql(["-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]); });

  it("três vezes: as colunas nascem vazias e as linhas de antes não mudam", () => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `CREATE SCHEMA ${SCHEMA};`]);
    psql(["-c", `CREATE TYPE "TipoDesconto" AS ENUM ('VALOR', 'PERCENTUAL');
      CREATE TABLE "contratos" ("id" TEXT PRIMARY KEY, "numero" TEXT NOT NULL, "valor_mensal" DECIMAL(10,2));
      INSERT INTO "contratos" VALUES ('c1', 'CT-0001', 1000), ('c2', 'CT-0002', NULL);`]);
    const antes = psql(["-c", `SELECT string_agg(id || numero || COALESCE(valor_mensal::text, '-'), '|' ORDER BY id) FROM contratos`]);
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect(psql(["-c", `SELECT string_agg(id || numero || COALESCE(valor_mensal::text, '-'), '|' ORDER BY id) FROM contratos`])).toBe(antes);
    expect(psql(["-c", `SELECT string_agg(column_name || ':' || udt_name || ':' || is_nullable, ',' ORDER BY column_name) FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'contratos' AND column_name LIKE 'multa%'`]))
      .toBe("multa_rescisao:numeric:YES,multa_rescisao_tipo:TipoDesconto:YES");
    expect(psql(["-c", `SELECT count(*) FROM contratos WHERE multa_rescisao IS NOT NULL OR multa_rescisao_tipo IS NOT NULL`])).toBe("0");
  });
});
