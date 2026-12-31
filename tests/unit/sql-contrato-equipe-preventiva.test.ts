/**
 * Equipe da preventiva do contrato: o SQL é aditivo e idempotente e bate com o schema. Com PG_TESTE_URL, roda de verdade
 * três vezes por cima de tabelas com linhas, que ficam iguais; apagar a equipe só esvazia o campo do contrato.
 */
import { afterAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-22_contrato_equipe_preventiva.sql");
const comandos = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
const modelo = (nome: string) => schema.slice(schema.indexOf(`\nmodel ${nome} {`), schema.indexOf("\n}", schema.indexOf(`\nmodel ${nome} {`)));

describe("SQL da equipe da preventiva", () => {
  it("só acrescenta coluna, índice e chave: nada é preenchido, apagado nem mudado de tipo", () => {
    expect(comandos).not.toMatch(/\b(DROP|TRUNCATE|INSERT|RENAME|ALTER COLUMN)\b/i);
    expect(comandos).not.toMatch(/\bUPDATE\s+"/i);
    expect(comandos).not.toMatch(/\bDELETE\s+FROM\b/i);
    expect(comandos.match(/ADD COLUMN IF NOT EXISTS/g)).toHaveLength(5);
    expect(comandos).not.toMatch(/ADD COLUMN (?!IF NOT EXISTS)/);
    expect(comandos).not.toMatch(/CREATE INDEX (?!IF NOT EXISTS)/);
  });
  it("o schema tem as mesmas colunas, todas opcionais", () => {
    expect(modelo("Contrato")).toMatch(/equipePreventivaId\s+String\?\s+@map\("equipe_preventiva_id"\)/);
    expect(modelo("Contrato")).toMatch(/tecnicoPreventivaId\s+String\?\s+@map\("tecnico_preventiva_id"\)/);
    expect(modelo("Contrato")).toMatch(/equipeReservaId\s+String\?\s+@map\("equipe_reserva_id"\)/);
    expect(modelo("Contrato")).toMatch(/tecnicoReservaId\s+String\?\s+@map\("tecnico_reserva_id"\)/);
    expect(modelo("TipoOs")).toMatch(/usarEquipeContrato\s+Boolean\?\s+@map\("usar_equipe_contrato"\)/);
  });
});

const URL = process.env.PG_TESTE_URL;
const SCHEMA = `teste_sql_equipe_contr_${process.pid}`;
const psql = (args: string[]) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();

describe.skipIf(!URL)("SQL da equipe da preventiva (PostgreSQL real)", () => {
  afterAll(() => { psql(["-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]); });

  it("três vezes: as colunas nascem vazias, as linhas de antes não mudam e as chaves não se repetem", () => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `CREATE SCHEMA ${SCHEMA};`]);
    psql(["-c", `CREATE TABLE "equipes" ("id" TEXT PRIMARY KEY); CREATE TABLE "tecnicos" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "tipos_os" ("id" TEXT PRIMARY KEY, "nome" TEXT); CREATE TABLE "contratos" ("id" TEXT PRIMARY KEY, "numero" TEXT NOT NULL);
      INSERT INTO "equipes" VALUES ('e1'); INSERT INTO "tecnicos" VALUES ('t1'); INSERT INTO "tipos_os" VALUES ('to1', 'Preventiva');
      INSERT INTO "contratos" VALUES ('c1', 'CT-0001'), ('c2', 'CT-0002');`]);
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect(psql(["-c", `SELECT string_agg(id || numero, '|' ORDER BY id) FROM contratos WHERE equipe_preventiva_id IS NULL AND tecnico_preventiva_id IS NULL AND equipe_reserva_id IS NULL AND tecnico_reserva_id IS NULL`])).toBe("c1CT-0001|c2CT-0002");
    expect(psql(["-c", `SELECT count(*) FROM tipos_os WHERE usar_equipe_contrato IS NULL`])).toBe("1");
    expect(psql(["-c", `SELECT string_agg(conname, ',' ORDER BY conname) FROM pg_constraint WHERE conrelid = '"contratos"'::regclass AND contype = 'f'`]))
      .toBe("contratos_equipe_preventiva_id_fkey,contratos_equipe_reserva_id_fkey,contratos_tecnico_preventiva_id_fkey,contratos_tecnico_reserva_id_fkey");
    psql(["-c", `UPDATE contratos SET equipe_preventiva_id = 'e1' WHERE id = 'c1'; DELETE FROM equipes WHERE id = 'e1';`]);
    expect(psql(["-c", `SELECT count(*) FROM contratos WHERE id = 'c1' AND equipe_preventiva_id IS NULL`])).toBe("1");
  });
});
