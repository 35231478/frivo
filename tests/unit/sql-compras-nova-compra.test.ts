/**
 * Nova compra: o SQL de produção (prisma/sql/2027-07-08_compras_nova_compra.sql) rodado DUAS vezes num PostgreSQL de
 * verdade, em schema descartável com um pedido de hoje: colunas e tabela novas, FKs e nenhuma linha mudada.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-07-08_compras_nova_compra.sql");
const SCHEMA = `teste_nova_compra_sql_${process.pid}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);

describe("SQL da Nova compra (arquivo)", () => {
  const texto = readFileSync(ARQUIVO, "utf8");
  it("só cria, e tudo IF NOT EXISTS", () => {
    expect(texto).not.toMatch(/^\s*(INSERT|UPDATE|DELETE|DROP|TRUNCATE)\b/im);
    expect(texto).not.toMatch(/ALTER COLUMN|RENAME/i);
    expect(texto.match(/ADD COLUMN (?!IF NOT EXISTS|…)/g)?.filter((x) => !x.includes("/")) ?? []).toEqual([]);
    expect(texto.match(/CREATE TABLE (?!IF NOT EXISTS)/g)).toBeNull();
    expect(texto.match(/CREATE (UNIQUE )?INDEX (?!IF NOT EXISTS)/g)).toBeNull();
  });
});

describe.skipIf(!URL)("SQL da Nova compra (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    sql(`CREATE TYPE "FormaPagamento" AS ENUM ('PIX', 'BOLETO');
      CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY); CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "categorias_financeiras" ("id" TEXT PRIMARY KEY); CREATE TABLE "centros_custo" ("id" TEXT PRIMARY KEY); CREATE TABLE "contas_bancarias" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "pedidos_compra_interno" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "numero" TEXT NOT NULL);
      INSERT INTO "empresas" VALUES ('e1'); INSERT INTO "pedidos_compra_interno" VALUES ('pc1', 'e1', 'PC-1');`);
    psql(["-f", ARQUIVO]); psql(["-f", ARQUIVO]);
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("o pedido de hoje continua igual: produto, sem movimento, gera financeiro, custos zero", () => {
    expect(sql(`SELECT "numero", "tipo_compra", "movimento" IS NULL, "gerar_financeiro", "frete", "desconto", "parcelas" IS NULL FROM "pedidos_compra_interno"`)).toBe("PC-1|PRODUTO|t|t|0.00|0.00|t");
  });
  it("a tabela de anexos existe e sai junto com o pedido", () => {
    sql(`INSERT INTO "pedido_compra_anexos" ("id", "empresa_id", "pedido_id", "nome", "tipo", "tamanho") VALUES ('a1', 'e1', 'pc1', 'x.pdf', 'application/pdf', 1)`);
    sql(`DELETE FROM "pedidos_compra_interno"`);
    expect(sql(`SELECT count(*) FROM "pedido_compra_anexos"`)).toBe("0");
  });
});
