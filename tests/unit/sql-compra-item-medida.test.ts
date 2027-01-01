/** A medida da compra: o SQL de produção rodado DUAS vezes num PostgreSQL de verdade, em schema descartável com um pedido de hoje */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-07-27_compra_item_medida.sql");
const SCHEMA = `teste_medida_sql_${process.pid}`;
const psql = (args: string[]) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();
const sql = (q: string) => psql(["-c", q]);

describe("SQL da medida da compra (arquivo)", () => {
  const texto = readFileSync(ARQUIVO, "utf8");
  it("só cria, e tudo IF NOT EXISTS", () => {
    expect(texto).not.toMatch(/^\s*(INSERT|UPDATE|DELETE|DROP|TRUNCATE|ALTER)\b/im);
    expect(texto.match(/CREATE TABLE (?!IF NOT EXISTS)/g)).toBeNull();
    expect(texto.match(/CREATE (UNIQUE )?INDEX (?!IF NOT EXISTS)/g)).toBeNull();
  });
});

describe.skipIf(!URL)("SQL da medida da compra (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    sql(`CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY); CREATE TABLE "pedidos_compra_recorrencia_itens" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "pedidos_compra_item" ("id" TEXT PRIMARY KEY, "quantidade" DECIMAL(10,2) NOT NULL);
      INSERT INTO "empresas" VALUES ('e1'); INSERT INTO "pedidos_compra_item" VALUES ('i1', 2.50);`);
    psql(["-f", ARQUIVO]); psql(["-f", ARQUIVO]);
  });
  afterAll(() => { if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`], { stdio: "pipe" }); });

  it("o pedido de hoje não muda, e a medida guarda 3 casas e sai junto com o item", () => {
    expect(sql(`SELECT quantidade FROM pedidos_compra_item`)).toBe("2.50");
    sql(`INSERT INTO compra_item_medidas (id, empresa_id, pedido_item_id, quantidade_compra, unidade_compra, fator_conversao, valor_compra, quantidade) VALUES ('m1','e1','i1',1.235,'rolo',15,100,18.525)`);
    expect(sql(`SELECT quantidade_compra, quantidade FROM compra_item_medidas`)).toBe("1.235|18.525");
    expect(() => sql(`INSERT INTO compra_item_medidas (id, empresa_id, pedido_item_id, quantidade_compra, unidade_compra, quantidade) VALUES ('m2','e1','i1',1,'rolo',1)`)).toThrow();
    sql(`DELETE FROM pedidos_compra_item WHERE id = 'i1'`);
    expect(sql(`SELECT count(*) FROM compra_item_medidas`)).toBe("0");
  });
});
