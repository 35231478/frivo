/**
 * NOTAS FISCAIS DE SERVIÇO, RPS: o SQL de produção (prisma/sql/2027-07-06_nfse_rps.sql) rodado de verdade num PostgreSQL
 * descartável, por cima de notas que já existem: cria só "rps_numero" e "rps_serie", vazias; não muda nenhuma linha nem
 * outra coluna; roda três vezes sem erro; e as colunas são as que o Prisma espera.
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/frivo_teste" npx vitest run tests/unit/sql-nfse-rps
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-06_nfse_rps.sql");
const SCHEMA = `teste_sql_nfse_rps_${process.pid}`;
const psql = (...args: string[]) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();
const sql = (q: string) => psql("-c", q);
const colunas = () => sql(`SELECT column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-') FROM information_schema.columns
  WHERE table_schema = '${SCHEMA}' AND table_name = 'notas_fiscais' ORDER BY ordinal_position`).split("\n");
const linhas = () => sql(`SELECT "id" || '|' || "status" || '|' || coalesce("numero", '-') FROM "notas_fiscais" ORDER BY "id"`);

it("o arquivo só acrescenta coluna, e o schema do Prisma tem as mesmas duas", () => {
  const comandos = fs.readFileSync(ARQUIVO, "utf8").replace(/--.*$/gm, "").split(";").map((c) => c.trim()).filter(Boolean);
  expect(comandos.filter((c) => !/^(BEGIN|COMMIT)$/.test(c)).every((c) => /^ALTER TABLE "notas_fiscais" ADD COLUMN IF NOT EXISTS "rps_(numero|serie)" TEXT$/.test(c))).toBe(true);
  const modelo = fs.readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8").match(/model NotaFiscal \{[\s\S]*?\n\}/)![0];
  expect(modelo).toMatch(/rpsNumero\s+String\?\s+@map\("rps_numero"\)/);
  expect(modelo).toMatch(/rpsSerie\s+String\?\s+@map\("rps_serie"\)/);
});

describe.skipIf(!URL)("SQL de produção: RPS da NFS-e (PostgreSQL real)", () => {
  beforeAll(() => {
    psql("-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`);
    sql(`CREATE TABLE "notas_fiscais" ("id" TEXT PRIMARY KEY, "status" TEXT NOT NULL, "numero" TEXT);
      INSERT INTO "notas_fiscais" VALUES ('n1', 'CONCLUIDO', '1001'), ('n2', 'REJEITADO', NULL);`);
  });
  afterAll(() => { psql("-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`); });

  it("três vezes: duas colunas novas e vazias; as notas não mudam; valor gravado entre as rodadas fica", () => {
    const [antesColunas, antesLinhas] = [colunas(), linhas()];
    psql("-f", ARQUIVO);
    expect(colunas()).toEqual([...antesColunas, "rps_numero text YES -", "rps_serie text YES -"]);
    expect(linhas()).toBe(antesLinhas);
    expect(sql(`SELECT count(*) FROM "notas_fiscais" WHERE "rps_numero" IS NULL AND "rps_serie" IS NULL`)).toBe("2");
    sql(`UPDATE "notas_fiscais" SET "rps_numero" = '77' WHERE "id" = 'n1'`);
    psql("-f", ARQUIVO); psql("-f", ARQUIVO);
    expect(sql(`SELECT "rps_numero" FROM "notas_fiscais" WHERE "id" = 'n1'`)).toBe("77");
    expect(colunas()).toHaveLength(antesColunas.length + 2);
  });
});
