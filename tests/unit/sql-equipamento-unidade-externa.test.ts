/**
 * T3 (17, leva de campo 05/12) — o SQL de produção (prisma/sql/2027-04-11_equipamento_unidade_externa.sql) rodado de
 * verdade num PostgreSQL descartável: só colunas NOVAS e anuláveis em "equipamentos" (dados da unidade externa e a
 * auto-referência "ligada_a_id" com índice e ON DELETE SET NULL), idempotente (roda duas vezes) e sem mexer no que existe.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/sql-equipamento-unidade-externa
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-04-11_equipamento_unidade_externa.sql");
const SCHEMA = `teste_equip_externa_${process.pid}`;

function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const COLUNAS = ["externa_marca", "externa_modelo", "externa_numero_serie", "externa_local", "ligada_a_id"];

describe.skipIf(!URL)("SQL de produção: unidade externa do equipamento (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`]);
    sql(`
      CREATE TABLE "equipamentos" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "marca" TEXT NOT NULL, "modelo" TEXT NOT NULL);
      INSERT INTO "equipamentos" VALUES ('eq1', 'e1', 'LG', 'S4'), ('eq2', 'e1', 'Daikin', 'FTXS');   -- dados reais que já existem
    `);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª vez: idempotente, não pode falhar
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]); });

  it("as cinco colunas existem: TEXT, anuláveis, sem padrão", () => {
    const linhas = sql(`SELECT column_name || ':' || data_type || ':' || is_nullable || ':' || coalesce(column_default, '-') FROM information_schema.columns
      WHERE table_schema = '${SCHEMA}' AND table_name = 'equipamentos' AND column_name = ANY(ARRAY['${COLUNAS.join("','")}']) ORDER BY column_name`);
    expect(linhas.split("\n")).toEqual([...COLUNAS].sort().map((c) => `${c}:text:YES:-`));
  });

  it("o que já existia não muda: as linhas antigas ficam com NULL nas colunas novas", () => {
    expect(sql(`SELECT id || '|' || marca || '|' || coalesce(externa_marca, 'null') || '|' || coalesce(ligada_a_id, 'null') FROM "equipamentos" ORDER BY id`).split("\n"))
      .toEqual(["eq1|LG|null|null", "eq2|Daikin|null|null"]);
  });

  it("ligada_a_id: índice, aponta para um equipamento que existe e, se a condensadora for apagada, a interna fica solta", () => {
    expect(sql(`SELECT indexname FROM pg_indexes WHERE schemaname = '${SCHEMA}' AND tablename = 'equipamentos' AND indexname = 'equipamentos_ligada_a_id_idx'`)).toBe("equipamentos_ligada_a_id_idx");
    expect(sql(`SELECT confdeltype FROM pg_constraint WHERE conname = 'equipamentos_ligada_a_id_fkey' AND connamespace = '${SCHEMA}'::regnamespace`)).toBe("n"); // SET NULL
    sql(`INSERT INTO "equipamentos" (id, empresa_id, marca, modelo) VALUES ('cond', 'e1', 'LG', 'Multi V')`);
    sql(`UPDATE "equipamentos" SET ligada_a_id = 'cond' WHERE id = 'eq1'`);
    expect(() => sql(`UPDATE "equipamentos" SET ligada_a_id = 'nao-existe' WHERE id = 'eq2'`)).toThrow();
    sql(`DELETE FROM "equipamentos" WHERE id = 'cond'`);
    expect(sql(`SELECT id || '|' || coalesce(ligada_a_id, 'null') FROM "equipamentos" WHERE id = 'eq1'`)).toBe("eq1|null");
  });

  it("é só aditivo: colunas novas e índice, numa transação, sem DROP/DELETE/UPDATE/ALTER de coluna existente nem enum", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    for (const c of COLUNAS) expect(fonte).toContain(`ADD COLUMN IF NOT EXISTS "${c}" TEXT;`);
    expect(fonte).toMatch(/CREATE INDEX IF NOT EXISTS "equipamentos_ligada_a_id_idx"/);
    expect(fonte).toMatch(/ON DELETE SET NULL/);
    expect(fonte).toMatch(/BEGIN;[\s\S]*COMMIT;/);
    // (a regra da chave estrangeira — "ON DELETE SET NULL ON UPDATE CASCADE" — não é comando)
    expect(fonte.replace(/ON DELETE SET NULL ON UPDATE CASCADE/g, "")).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|ALTER COLUMN|CREATE TYPE|ALTER TYPE)\b/i);
  });

  it("o schema do Prisma aponta para as mesmas colunas e para a mesma relação", () => {
    const schema = fs.readFileSync(path.resolve(__dirname, "../../prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/externaMarca\s+String\?\s+@map\("externa_marca"\)/);
    expect(schema).toMatch(/externaModelo\s+String\?\s+@map\("externa_modelo"\)/);
    expect(schema).toMatch(/externaNumeroSerie\s+String\?\s+@map\("externa_numero_serie"\)/);
    expect(schema).toMatch(/externaLocal\s+String\?\s+@map\("externa_local"\)/);
    expect(schema).toMatch(/ligadaAId\s+String\?\s+@map\("ligada_a_id"\)/);
    expect(schema).toMatch(/ligadaA\s+Equipamento\?\s+@relation\("EquipamentoLigado", fields: \[ligadaAId\], references: \[id\], onDelete: SetNull\)/);
    expect(schema).toMatch(/@@index\(\[ligadaAId\]\)/);
  });
});
