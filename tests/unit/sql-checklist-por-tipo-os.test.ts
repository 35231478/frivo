/**
 * D10 — o SQL de produção (prisma/sql/2027-02-24_checklist_por_tipo_os.sql) rodado de verdade num PostgreSQL
 * descartável, por cima do que já existe em produção (checklist_tipo_itens com itens, empresas, tipos de equipamento,
 * atividades): duas tabelas novas + uma coluna NULA; idempotente (roda 3×); só aditivo (nenhum UPDATE: os itens que já
 * existem ficam com modelo_id NULO = o checklist geral); IDÊNTICO ao que o Prisma espera (comparado com `prisma db push`);
 * um vizinho no mesmo banco com uma chave de mesmo nome (outro schema) não impede as nossas de nascer.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-checklist-por-tipo-os
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-02-24_checklist_por_tipo_os.sql");
const SCHEMA = `teste_sql_d10_${process.pid}`;
const PRISMA = `teste_sql_d10_prisma_${process.pid}`;
const VIZINHO = `teste_sql_d10_vizinho_${process.pid}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const TABELAS = ["checklist_modelos", "atividade_checklist_modelos"];
const colunas = (schema: string, tabela: string) => sql(`SELECT string_agg(column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-'), ' | ' ORDER BY column_name)
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}'`, schema);
const indices = (schema: string, tabela: string) => sql(`SELECT string_agg(regexp_replace(indexdef, ' ON [^ ]+\\.', ' ON '), ' | ' ORDER BY indexname)
  FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${tabela}'`, schema);
const chaves = (schema: string, tabela: string) => sql(`SELECT string_agg(conname || ' ' || regexp_replace(pg_get_constraintdef(c.oid), '${schema}\\.', '', 'g'), ' | ' ORDER BY conname)
  FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace
  WHERE n.nspname = '${schema}' AND t.relname = '${tabela}' AND c.contype = 'f'`, schema);

describe.skipIf(!URL)("SQL de produção: D10 — checklist por tipo de OS (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q",
      "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`,
      "-c", `DROP SCHEMA IF EXISTS ${VIZINHO} CASCADE; CREATE SCHEMA ${VIZINHO};`]);
    // O que já existe em produção (e as tabelas novas referenciam): um item do checklist de hoje continua de pé
    sql(`CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY); CREATE TABLE "tipos_equipamento_custom" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "atividades_os" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "checklist_tipo_itens" ("id" TEXT PRIMARY KEY, "tipo_equipamento_id" TEXT NOT NULL, "texto" TEXT NOT NULL);
      INSERT INTO "checklist_tipo_itens" VALUES ('i1', 't1', 'Limpeza dos filtros'), ('i2', 't1', 'Dreno');`);
    // Um vizinho no MESMO banco com chaves de mesmo nome (outro schema): não pode impedir as nossas
    sql(`CREATE TABLE ${VIZINHO}.checklist_modelos (id TEXT PRIMARY KEY); CREATE TABLE ${VIZINHO}.checklist_tipo_itens (id TEXT PRIMARY KEY, modelo_id TEXT);
      ALTER TABLE ${VIZINHO}.checklist_tipo_itens ADD CONSTRAINT checklist_tipo_itens_modelo_id_fkey FOREIGN KEY (modelo_id) REFERENCES ${VIZINHO}.checklist_modelos(id);`);
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]); // 3×: idempotente
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  }, 240_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${VIZINHO} CASCADE;`]); });

  it.each(TABELAS)("a tabela %s fica IDÊNTICA à do Prisma: colunas, tipos, padrões, índices e chaves", (tabela) => {
    // O que um SQL POSTERIOR acrescenta fica fora daqui (é testado no teste dele):
    // atividade_checklist_modelos.sem_checklist (2027-04-10) — sql-app-fotos-checklist-abas.test.ts
    const DEPOIS = /^sem_checklist /;
    const semDepois = (x: string) => x.split(" | ").filter((c) => !DEPOIS.test(c)).join(" | ");
    expect(colunas(SCHEMA, tabela)).not.toBe("");
    expect(colunas(SCHEMA, tabela)).toBe(semDepois(colunas(PRISMA, tabela)));
    expect(indices(SCHEMA, tabela)).toBe(indices(PRISMA, tabela));
    expect(chaves(SCHEMA, tabela)).toBe(chaves(PRISMA, tabela));
  });

  it("a coluna nova do item é idêntica à do Prisma (texto, nula, sem padrão), com o índice e a chave", () => {
    const col = (s: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-')
      FROM information_schema.columns WHERE table_schema = '${s}' AND table_name = 'checklist_tipo_itens' AND column_name = 'modelo_id'`, s);
    expect(col(SCHEMA)).toBe("modelo_id text YES -");
    expect(col(SCHEMA)).toBe(col(PRISMA));
    expect(sql(`SELECT count(*) FROM pg_indexes WHERE schemaname = '${SCHEMA}' AND indexname = 'checklist_tipo_itens_modelo_id_idx'`)).toBe("1");
    expect(sql(`SELECT count(*) FROM pg_constraint WHERE conname = 'checklist_tipo_itens_modelo_id_fkey' AND conrelid = '${SCHEMA}.checklist_tipo_itens'::regclass`)).toBe("1");
  });

  it("os itens que já existem ficam no checklist GERAL (modelo nulo): nenhum UPDATE, nada removido", () => {
    expect(sql(`SELECT string_agg(id || ':' || coalesce(modelo_id, 'GERAL'), ',' ORDER BY id) FROM checklist_tipo_itens`)).toBe("i1:GERAL,i2:GERAL");
    const texto = fs.readFileSync(ARQUIVO, "utf8").replace(/--.*$/gm, "");
    // nenhum comando que apaga ou muda o que existe (as chaves estrangeiras têm "ON DELETE/ON UPDATE", que não são comandos)
    expect(texto).not.toMatch(/^\s*(UPDATE|DELETE|DROP|TRUNCATE)\b/im);
    expect(texto).not.toMatch(/\bRENAME\b/i);
    expect(texto).not.toMatch(/ALTER TABLE "\w+" (ALTER|DROP)/i);
  });

  it("o congelado é um por atividade × tipo de equipamento (a chave única segura a corrida)", () => {
    sql(`INSERT INTO empresas VALUES ('e1'); INSERT INTO tipos_equipamento_custom VALUES ('t1'); INSERT INTO atividades_os VALUES ('a1');
      INSERT INTO atividade_checklist_modelos (id, empresa_id, atividade_id, tipo_equipamento_id) VALUES ('x1', 'e1', 'a1', 't1');`);
    expect(() => sql(`INSERT INTO atividade_checklist_modelos (id, empresa_id, atividade_id, tipo_equipamento_id) VALUES ('x2', 'e1', 'a1', 't1')`)).toThrow(/duplicate key/);
  });
});
