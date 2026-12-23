/**
 * Licitações de ponta a ponta: o SQL de produção (prisma/sql/2027-07-02_licitacoes_ponta_a_ponta.sql) rodado de verdade
 * num PostgreSQL descartável, por cima do quadro e das datas — colunas e tabelas novas, idempotente, igual ao que o
 * Prisma espera e só aditivo.
 *   PG_TESTE_URL="postgresql://postgres:pg@localhost:5432/frivo_teste" npx vitest run tests/unit/sql-licitacoes-ponta-a-ponta
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ANTERIORES = ["prisma/sql/2027-05-09_licitacoes.sql", "prisma/sql/2027-05-10_licitacao_datas.sql"].map((f) => path.join(RAIZ, f));
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-02_licitacoes_ponta_a_ponta.sql");
/** A obra da ganha (licitacoes.projeto_id), aditivo, roda depois deste e também 2 vezes */
const OBRA = path.join(RAIZ, "prisma/sql/2027-07-03_licitacao_obra.sql");
const SCHEMA = `teste_licit_pap_sql_${process.pid}`;
const PRISMA = `teste_licit_pap_sql_prisma_${process.pid}`;
const TABELAS = ["licitacoes", "licitacao_itens", "licitacao_exigencias", "licitacao_lances", "licitacao_achados", "licitacao_pedidos", "licitacao_pedido_itens"];

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

// O mínimo das tabelas de antes; dados fictícios
const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "empresa_modulos" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "modulo" TEXT NOT NULL, "ativo" BOOLEAN NOT NULL);
  CREATE TABLE "perfis_acesso" ("id" TEXT PRIMARY KEY, "permissoes" JSONB NOT NULL);
  INSERT INTO "perfis_acesso" VALUES ('pf1', '{"licitacao": {"visualizar": true}}');
  INSERT INTO "empresas" VALUES ('e1', 'Empresa A (fictícia)');
  INSERT INTO "usuarios" VALUES ('u1', 'Pessoa fictícia');
`;
const colunas = (schema: string, t: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ' ' || coalesce(numeric_scale::text, '-') || ' ' || coalesce(datetime_precision::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, t: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' ORDER BY indexname`);
const chaves = (schema: string, t: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass ORDER BY conname`);

describe.skipIf(!URL)("SQL de produção: Licitações de ponta a ponta (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    for (const f of ANTERIORES) psql(["-f", f]);
    // um cartão de antes (com data): as colunas novas nascem vazias e nada dele muda
    sql(`INSERT INTO "licitacoes" ("id", "empresa_id", "numero", "orgao", "objeto", "atualizado_em") VALUES ('l1', 'e1', 'PE 1/2027', 'Órgão fictício', 'Objeto fictício', now())`);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª e 3ª vez: idempotente
    psql(["-f", ARQUIVO]);
    psql(["-f", OBRA]);
    psql(["-f", OBRA]);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  }, 180_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("as tabelas (e as colunas novas do cartão) são IDÊNTICAS às que o Prisma espera", () => {
    for (const t of TABELAS) {
      expect(colunas(SCHEMA, t), t).toBe(colunas(PRISMA, t));
      expect(indices(SCHEMA, t), t).toBe(indices(PRISMA, t));
      expect(chaves(SCHEMA, t), t).toBe(chaves(PRISMA, t));
    }
  });

  it("o cartão de antes fica como estava; apagar a licitação leva itens, pedidos, exigências, lances e achados", () => {
    expect(sql(`SELECT concat_ws('|', "etapa", coalesce("cliente_id", 'null'), coalesce("bdi"::text, 'null'), coalesce("ata_valida_ate"::text, 'null')) FROM "licitacoes" WHERE "id" = 'l1'`)).toBe("TRIAGEM|null|null|null");
    sql(`INSERT INTO "licitacao_itens" ("id", "empresa_id", "licitacao_id", "descricao", "atualizado_em") VALUES ('i1', 'e1', 'l1', 'Manutenção preventiva', now())`);
    expect(sql(`SELECT "quantidade"::text || '|' || "ordem" FROM "licitacao_itens"`)).toBe("1.000|0");
    sql(`INSERT INTO "licitacao_pedidos" ("id", "empresa_id", "licitacao_id", "numero", "data", "atualizado_em") VALUES ('p1', 'e1', 'l1', 'OF 1', '2027-03-01', now())`);
    sql(`INSERT INTO "licitacao_pedido_itens" ("id", "empresa_id", "pedido_id", "item_id", "quantidade") VALUES ('pi1', 'e1', 'p1', 'i1', 5)`);
    expect(() => sql(`INSERT INTO "licitacao_pedido_itens" ("id", "empresa_id", "pedido_id", "item_id", "quantidade") VALUES ('pi2', 'e1', 'p1', 'i1', 1)`)).toThrow(); // a mesma linha duas vezes no pedido
    sql(`INSERT INTO "licitacao_exigencias" ("id", "empresa_id", "licitacao_id", "descricao", "atualizado_em") VALUES ('x1', 'e1', 'l1', 'CRF do FGTS', now())`);
    sql(`INSERT INTO "licitacao_lances" ("id", "empresa_id", "licitacao_id", "valor") VALUES ('la1', 'e1', 'l1', 91000)`);
    sql(`INSERT INTO "licitacao_achados" ("id", "empresa_id", "licitacao_id", "tipo", "texto") VALUES ('a1', 'e1', 'l1', 'RISCO', 'Multa de 10%')`);
    expect(sql(`SELECT "situacao" || '|' || "nosso" FROM "licitacao_achados", "licitacao_lances"`)).toBe("SUGERIDO|true");
    sql(`DELETE FROM "licitacoes" WHERE "id" = 'l1'`);
    expect(sql(`SELECT (SELECT count(*) FROM "licitacao_itens") + (SELECT count(*) FROM "licitacao_pedidos") + (SELECT count(*) FROM "licitacao_pedido_itens")
      + (SELECT count(*) FROM "licitacao_exigencias") + (SELECT count(*) FROM "licitacao_lances") + (SELECT count(*) FROM "licitacao_achados")`)).toBe("0");
  });

  it("é só aditivo: colunas opcionais, tabelas novas, índices e chaves guardados, numa transação; nenhum módulo, nenhum perfil", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect([...fonte.matchAll(/CREATE TABLE IF NOT EXISTS "([a-z_]+)"/g)].map((m) => m[1]).sort()).toEqual(TABELAS.slice(1).sort());
    expect(fonte.match(/CREATE TABLE/g)?.length).toBe(6);
    expect(fonte.match(/ADD COLUMN/g)?.length).toBe(fonte.match(/ADD COLUMN IF NOT EXISTS/g)?.length);
    expect(fonte).not.toMatch(/ADD COLUMN IF NOT EXISTS "[a-z_]+" [A-Z0-9()]+ NOT NULL/);
    expect(fonte.match(/CREATE (?:UNIQUE )?INDEX/g)?.length).toBe(fonte.match(/CREATE (?:UNIQUE )?INDEX IF NOT EXISTS/g)?.length);
    expect(fonte.match(/IF NOT EXISTS \(\s*SELECT 1 FROM pg_constraint/g)?.length).toBe(fonte.match(/ADD CONSTRAINT/g)?.length);
    expect(fonte.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL|RESTRICT)/g, "")).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|INSERT|RENAME|empresa_modulos|perfis_acesso)\b/i);
    expect(sql(`SELECT count(*) FROM "empresa_modulos"`)).toBe("0");
    expect(sql(`SELECT "permissoes"::text FROM "perfis_acesso"`)).toBe(`{"licitacao": {"visualizar": true}}`);
    expect(fonte).toMatch(/^BEGIN;/m);
    expect(fonte).toMatch(/^COMMIT;/m);
  });
});
