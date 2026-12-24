/**
 * Estoque no padrão Conta Azul: o SQL de produção (prisma/sql/2027-07-10_estoque_unidades_locais.sql) rodado DUAS vezes
 * num PostgreSQL de verdade, em schema descartável com o estoque de hoje: tabelas e coluna novas, nenhum saldo mudado.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-07-10_estoque_unidades_locais.sql");
const SCHEMA = `teste_unid_locais_sql_${process.pid}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);

describe("SQL de unidades e locais (arquivo)", () => {
  const texto = readFileSync(ARQUIVO, "utf8");
  it("só cria, e tudo IF NOT EXISTS", () => {
    expect(texto).not.toMatch(/^\s*(INSERT|UPDATE|DELETE|DROP|TRUNCATE)\b/im);
    expect(texto).not.toMatch(/ALTER COLUMN|RENAME/i);
    expect(texto.match(/CREATE TABLE (?!IF NOT EXISTS)/g)).toBeNull();
    expect(texto.match(/CREATE (UNIQUE )?INDEX (?!IF NOT EXISTS)/g)).toBeNull();
    expect(texto.match(/ADD COLUMN (?!IF NOT EXISTS)/g)).toBeNull();
  });
});

describe.skipIf(!URL)("SQL de unidades e locais (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    sql(`CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "produtos" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "unidade" TEXT NOT NULL, "saldo" DECIMAL(12,3) NOT NULL);
      CREATE TABLE "estoque_transferencias" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "quantidade" DECIMAL(12,3) NOT NULL);
      INSERT INTO "empresas" VALUES ('e1'), ('e2');
      INSERT INTO "produtos" VALUES ('p1', 'e1', 'un', 12.5);
      INSERT INTO "estoque_transferencias" VALUES ('t1', 'e1', 3);`);
    psql(["-f", ARQUIVO]); psql(["-f", ARQUIVO]);
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("o produto e a transferência de hoje continuam iguais; o local da transferência nasce vazio (o principal)", () => {
    expect(sql(`SELECT "unidade", "saldo" FROM "produtos"`)).toBe("un|12.500");
    expect(sql(`SELECT "quantidade", "local_id" IS NULL FROM "estoque_transferencias"`)).toBe("3.000|t");
  });
  it("as tabelas nascem vazias: as unidades e o Almoxarifado entram no primeiro uso", () => {
    expect(sql(`SELECT (SELECT count(*) FROM "unidades_medida") + (SELECT count(*) FROM "locais_estoque")`)).toBe("0");
  });
  it("um local principal por empresa, e o nome não se repete na mesma empresa", () => {
    sql(`INSERT INTO "locais_estoque" ("id", "empresa_id", "nome", "principal", "padrao") VALUES ('l1', 'e1', 'Almoxarifado', true, true), ('l2', 'e2', 'Almoxarifado', true, true)`);
    expect(() => sql(`INSERT INTO "locais_estoque" ("id", "empresa_id", "nome", "principal") VALUES ('l3', 'e1', 'Outro', true)`)).toThrow();
    expect(() => sql(`INSERT INTO "locais_estoque" ("id", "empresa_id", "nome") VALUES ('l4', 'e1', 'Almoxarifado')`)).toThrow();
  });
  it("o local com transferência não se apaga", () => {
    sql(`INSERT INTO "locais_estoque" ("id", "empresa_id", "nome") VALUES ('l5', 'e1', 'Filial')`);
    sql(`INSERT INTO "estoque_transferencias_locais" ("id", "empresa_id", "produto_id", "de_local_id", "para_local_id", "quantidade") VALUES ('x1', 'e1', 'p1', 'l1', 'l5', 2)`);
    expect(() => sql(`DELETE FROM "locais_estoque" WHERE "id" = 'l5'`)).toThrow();
  });
});
