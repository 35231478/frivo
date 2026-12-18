/**
 * ES-03 (varredura 16/12) — o SQL de produção (prisma/sql/2027-06-11_estoque_origem_entrada_manual.sql) rodado de
 * verdade num PostgreSQL: schema descartável com o enum e o razão como estão HOJE, roda o arquivo DUAS vezes e confere
 * que o valor novo entra no fim, que nenhuma linha antiga muda e que o razão aceita o valor novo. E o schema.prisma
 * tem o mesmo valor.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-estoque-origem-entrada-manual
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-06-11_estoque_origem_entrada_manual.sql");
const SCHEMA = `teste_origem_entrada_manual_${process.pid}`;

function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` },
    encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);
const valores = () => sql(`SELECT string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder) FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE t.typname = 'OrigemMovimentacaoEstoque' AND n.nspname = '${SCHEMA}'`);

describe("o arquivo é só aditivo", () => {
  it("só ADD VALUE IF NOT EXISTS; nada de DROP, RENAME, UPDATE ou DELETE", () => {
    const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(corpo).toMatch(/ALTER TYPE "OrigemMovimentacaoEstoque" ADD VALUE IF NOT EXISTS 'ENTRADA_MANUAL';/);
    expect(corpo).not.toMatch(/\b(DROP|RENAME|UPDATE|DELETE)\b/i);
  });
  it("o schema.prisma tem o mesmo valor no enum", () => {
    const schema = readFileSync(path.resolve(__dirname, "../../prisma/schema.prisma"), "utf8");
    const bloco = schema.match(/enum OrigemMovimentacaoEstoque \{([\s\S]*?)\}/)![1];
    expect(bloco.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("///"))).toEqual(["COMPRA", "OS", "AJUSTE", "INVENTARIO", "ENTRADA_MANUAL"]);
  });
});

describe.skipIf(!URL)("SQL de produção: origem ENTRADA_MANUAL (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`]);
    sql(`
      CREATE TYPE "OrigemMovimentacaoEstoque" AS ENUM ('COMPRA', 'OS', 'AJUSTE', 'INVENTARIO');
      CREATE TABLE "movimentacoes_estoque" ("id" TEXT PRIMARY KEY, "origem" "OrigemMovimentacaoEstoque" NOT NULL);
      INSERT INTO "movimentacoes_estoque" VALUES ('m1', 'COMPRA'), ('m2', 'OS');
    `);
    rodar();
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]); });

  it("o valor novo entra no fim, uma vez só (rodando 2x); as linhas antigas não mudam; o razão aceita o valor novo", () => {
    expect(valores()).toBe("COMPRA,OS,AJUSTE,INVENTARIO,ENTRADA_MANUAL");
    expect(sql(`SELECT string_agg(id || '=' || origem, ',' ORDER BY id) FROM "movimentacoes_estoque"`)).toBe("m1=COMPRA,m2=OS");
    sql(`INSERT INTO "movimentacoes_estoque" VALUES ('m3', 'ENTRADA_MANUAL')`);
    expect(sql(`SELECT origem FROM "movimentacoes_estoque" WHERE id = 'm3'`)).toBe("ENTRADA_MANUAL");
  });
});
