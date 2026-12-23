/**
 * F10 (docs/fluxo-extrato/proposta.md, Parte 7): os dois SQL de produção da conciliação bancária
 * (prisma/sql/2027-05-21_conciliacao_bancaria.sql e 2027-05-21_conciliacao_preferencias.sql) rodados de verdade num
 * PostgreSQL descartável: as quatro tabelas ficam IDÊNTICAS às que o Prisma espera (colunas, índices, chaves),
 * idempotente (3×), e o que o SQL tem a mais: os CHECKs e os dois índices únicos parciais.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-conciliacao-bancaria
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
// PR4 da conciliação: o saldo do banco na importação (2 colunas a mais em extrato_importacoes); lote 2: as colunas da automática
const ARQUIVOS = ["2027-05-21_conciliacao_bancaria.sql", "2027-05-21_conciliacao_preferencias.sql", "2027-06-24_conciliacao_saldo_banco.sql", "2027-07-06_conciliacao_automatica.sql"].map((f) => path.join(RAIZ, "prisma/sql", f));
const SCHEMA = `teste_conc_sql_${process.pid}`;
const PRISMA = `teste_conc_sql_prisma_${process.pid}`;
const TABELAS = ["extrato_importacoes", "extrato_itens", "conciliacoes", "conciliacao_preferencias"];
const A_MAIS = ["conciliacoes_pagamento_ativa_key", "conciliacoes_recebimento_ativa_key"];

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const push = (schema: string) => {
  const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
  execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
};
const lista = TABELAS.map((t) => `'${t}'`).join(", ");
const colunas = (schema: string) => sql(`SELECT table_name || '.' || column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ',' || coalesce(numeric_scale::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name IN (${lista}) ORDER BY table_name, column_name`);
const indices = (schema: string, comAMais = false) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename IN (${lista})
  ${comAMais ? "" : `AND indexname NOT IN (${A_MAIS.map((i) => `'${i}'`).join(", ")})`} ORDER BY indexname`);
const chaves = (schema: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND (SELECT relname FROM pg_class WHERE oid = c.conrelid) IN (${lista}) AND contype <> 'c' ORDER BY conname`);
const checks = (schema: string) => sql(`SELECT conname FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND (SELECT relname FROM pg_class WHERE oid = c.conrelid) IN (${lista}) AND contype = 'c' ORDER BY conname`);

describe.skipIf(!URL)("SQL de produção: conciliação bancária (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    push(PRISMA);
    // O banco de antes: o schema inteiro do Prisma sem as tabelas novas (só aqui, num banco descartável)
    push(SCHEMA);
    sql(`DROP TABLE ${[...TABELAS].reverse().map((t) => `"${t}"`).join(", ")} CASCADE`);
    for (let i = 0; i < 3; i++) for (const f of ARQUIVOS) psql(["-f", f]); // 3×: idempotente
    sql(`INSERT INTO "empresas" ("id", "nome", "cnpj", "email", "atualizado_em") VALUES ('e1', 'E', '1', 'e@x', now());
      INSERT INTO "contas_bancarias" ("id", "empresa_id", "nome", "atualizado_em") VALUES ('c1', 'e1', 'C1', now());
      INSERT INTO "extrato_importacoes" ("id", "empresa_id", "conta_bancaria_id", "arquivo_nome") VALUES ('i1', 'e1', 'c1', 'x.ofx');
      INSERT INTO "extrato_itens" ("id", "empresa_id", "conta_bancaria_id", "importacao_id", "data", "valor", "descricao", "id_banco")
        VALUES ('l1', 'e1', 'c1', 'i1', '2026-12-07', 10, 'PIX', 'F1'), ('l2', 'e1', 'c1', 'i1', '2026-12-07', -5, 'TARIFA', 'F2')`);
  }, 240_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("as quatro tabelas ficam IDÊNTICAS às que o Prisma espera: colunas, tipos, índices e chaves", () => {
    expect(colunas(SCHEMA)).toBe(colunas(PRISMA));
    expect(indices(SCHEMA)).toBe(indices(PRISMA));
    expect(chaves(SCHEMA)).toBe(chaves(PRISMA));
    expect(chaves(SCHEMA)).toMatch(/extrato_itens_conta_bancaria_id_fkey FOREIGN KEY \(conta_bancaria_id\) REFERENCES contas_bancarias\(id\) ON UPDATE CASCADE ON DELETE RESTRICT/);
  });

  it("a mais, uma vez só mesmo rodando 3×: os CHECKs e os dois índices únicos parciais", () => {
    expect(checks(SCHEMA).split("\n")).toEqual(["conciliacoes_criou_check", "conciliacoes_um_movimento_check", "extrato_itens_situacao_check"]);
    expect(indices(SCHEMA, true).split("\n").filter((i) => /_ativa_key/.test(i))).toHaveLength(2);
    expect(() => sql(`UPDATE "extrato_itens" SET "situacao" = 'OUTRA' WHERE "id" = 'l1'`)).toThrow(/extrato_itens_situacao_check/);
    // nenhum movimento, ou dois: recusa
    expect(() => sql(`INSERT INTO "conciliacoes" ("id", "empresa_id", "extrato_item_id") VALUES ('x1', 'e1', 'l1')`)).toThrow(/conciliacoes_um_movimento_check/);
  });

  it("a mesma linha do banco não entra duas vezes na conta; a conta com extrato não se exclui", () => {
    expect(() => sql(`INSERT INTO "extrato_itens" ("id", "empresa_id", "conta_bancaria_id", "importacao_id", "data", "valor", "descricao", "id_banco")
      VALUES ('l3', 'e1', 'c1', 'i1', '2026-12-08', 10, 'PIX', 'F1')`)).toThrow(/extrato_itens_conta_bancaria_id_id_banco_key/);
    expect(() => sql(`DELETE FROM "contas_bancarias" WHERE "id" = 'c1'`)).toThrow(/_conta_bancaria_id_fkey/);
  });

  it("o SQL é só aditivo: nenhum UPDATE, DELETE, DROP nem INSERT", () => {
    for (const f of ARQUIVOS) {
      const corpo = readFileSync(f, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").replace(/ON (DELETE|UPDATE) (RESTRICT|CASCADE|SET NULL)/g, "");
      expect(corpo, f).not.toMatch(/\b(UPDATE|DELETE|DROP|INSERT|TRUNCATE)\b/);
    }
  });
});
