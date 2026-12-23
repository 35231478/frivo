/**
 * FOLHA NO FINANCEIRO — o SQL de produção (prisma/sql/2027-07-07_folha_no_financeiro.sql) num PostgreSQL descartável, por
 * cima de um banco em uso: cria DUAS tabelas e UMA coluna vazia, não muda nada do que existe, roda três vezes sem efeito,
 * não aceita a mesma chave duas vezes no mês e dá exatamente o que o Prisma espera.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 60_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-07_folha_no_financeiro.sql");
const SCHEMA = `teste_sql_folha_fin_${process.pid}`;
const PRISMA = `teste_sql_folha_fin_prisma_${process.pid}`;
const T = "folha_financeiro", I = "folha_financeiro_itens", COLUNA = "folha_financeiro";

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

/** O banco hoje: o que o arquivo referencia, já em uso (o custo de pessoal tem colaborador e foto do mês) */
const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "tecnicos" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas"("id") ON DELETE CASCADE, "nome" TEXT NOT NULL);
  CREATE TABLE "folha_snapshots" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "competencia" TEXT NOT NULL, "colaborador_id" TEXT NOT NULL, "custo_total" DECIMAL(12,2) NOT NULL);
  CREATE TABLE "contas_pagar" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas"("id") ON DELETE CASCADE, "numero" TEXT NOT NULL);
  CREATE TABLE "configuracoes" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL UNIQUE REFERENCES "empresas"("id") ON DELETE CASCADE, "garantia_equipamento_aviso_dias" INTEGER NOT NULL DEFAULT 30);
  INSERT INTO "empresas" VALUES ('e1', 'Clima Total'), ('e2', 'Outra');
  INSERT INTO "usuarios" VALUES ('u1', 'Ana'), ('u2', 'Beto');
  INSERT INTO "tecnicos" VALUES ('t1', 'e1', 'João'), ('t2', 'e1', 'Maria'), ('t3', 'e2', 'Zé');
  INSERT INTO "folha_snapshots" VALUES ('f1', 'e1', '2026-11', 't1', 4321.09);
  INSERT INTO "contas_pagar" VALUES ('p1', 'e1', 'CP-1'), ('p2', 'e1', 'CP-2'), ('p3', 'e2', 'CP-1');
  INSERT INTO "configuracoes" VALUES ('c1', 'e1');
`;
const colunas = (schema: string, tabela: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(datetime_precision::text, '-') || ' ' || coalesce(numeric_precision::text, '-') || ',' || coalesce(numeric_scale::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, tabela: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${tabela}' ORDER BY indexname`);
const chaves = (schema: string, tabela: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${tabela}'::regclass ORDER BY conname`);
const tabelas = () => sql(`SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`).split(",");
const linhas = (tabela: string) => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM "${tabela}" t`);
const retrato = (lista: string[]) => lista.map((t) => `${t}\n${colunas(SCHEMA, t)}\n${indices(SCHEMA, t)}\n${chaves(SCHEMA, t)}\n${linhas(t)}`).join("\n=====\n");
const folha = (id: string, empresa = "e1", mes = "2026-02") => sql(`INSERT INTO "${T}" ("id", "empresa_id", "competencia") VALUES ('${id}', '${empresa}', '${mes}')`);
const item = (id: string, folhaId: string, chave: string, conta: string | null, empresa = "e1") =>
  sql(`INSERT INTO "${I}" ("id", "empresa_id", "folha_id", "chave", "item", "conta_pagar_id", "valor_folha", "lancado_por_nome") VALUES ('${id}', '${empresa}', '${folhaId}', '${chave}', 'SALARIO', ${conta ? `'${conta}'` : "NULL"}, 3120.00, 'Ana')`);
/** A coluna nova fora da comparação: o resto de configuracoes precisa ficar igual */
const semNova = (t: string) => t.split("\n").filter((l) => !l.startsWith(`${COLUNA} `)).join("\n").replace("(c1,e1,30,)", "(c1,e1,30)");

describe.skipIf(!URL)("SQL de produção: folha no financeiro (PostgreSQL real)", () => {
  let antes = { tabelas: [] as string[], existentes: "" };

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    antes = { tabelas: tabelas(), existentes: retrato(tabelas()) };
    psql(["-f", ARQUIVO]);
  }, 120_000);

  afterAll(() => {
    if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("cria DUAS tabelas e UMA coluna vazia, e mais nada: o que existe não ganha, perde nem muda", () => {
    expect(tabelas()).toEqual([...antes.tabelas, T, I].sort());
    expect(semNova(retrato(antes.tabelas))).toBe(antes.existentes);
    expect(sql(`SELECT coalesce("${COLUNA}"::text, 'vazia') FROM "configuracoes"`)).toBe("vazia");
    expect(sql(`SELECT (SELECT count(*) FROM "${T}") + (SELECT count(*) FROM "${I}")`)).toBe("0");
  });

  it("a mesma competência e a mesma chave não entram duas vezes; outro mês e outra empresa, sim", () => {
    folha("f1"); folha("f2", "e1", "2026-03"); folha("f3", "e2");
    expect(() => folha("fx")).toThrow(/folha_financeiro_empresa_id_competencia_key/);
    item("i1", "f1", "SALARIO:t1", "p1"); item("i2", "f1", "SALARIO:t2", "p2"); item("i3", "f2", "SALARIO:t1", null); item("i4", "f3", "SALARIO:t1", "p3", "e2");
    expect(() => item("ix", "f1", "SALARIO:t1", null)).toThrow(/folha_financeiro_itens_folha_id_chave_key/);
    expect(() => item("iy", "f1", "FGTS", "p1")).toThrow(/folha_financeiro_itens_conta_pagar_id_key/);
  });

  it("é IDEMPOTENTE: rodar de novo (três vezes), com folha lançada, não dá erro e não muda nada", () => {
    const depois = retrato(tabelas());
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect(retrato(tabelas())).toBe(depois);
  });

  it("apagar a conta solta o item; apagar a empresa leva os dela, e só os dela", () => {
    sql(`DELETE FROM "contas_pagar" WHERE "id" = 'p2'`);
    sql(`DELETE FROM "empresas" WHERE "id" = 'e2'`);
    expect(sql(`SELECT string_agg("id" || ':' || coalesce("conta_pagar_id", '-'), ',' ORDER BY "id") FROM "${I}"`)).toBe("i1:p1,i2:-,i3:-");
  });

  it("o arquivo só ACRESCENTA, cada comando com a sua guarda", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(fonte).not.toMatch(/CREATE TYPE|ALTER TYPE|DROP |TRUNCATE|DELETE FROM|UPDATE "|ALTER COLUMN|RENAME|INSERT /);
    expect(fonte.match(/CREATE TABLE IF NOT EXISTS/g)).toHaveLength(2);
    expect(fonte.match(/CREATE TABLE/g)).toHaveLength(2);
    expect(fonte.match(/ALTER TABLE/g)).toHaveLength(1);
    expect(fonte.match(/ADD COLUMN IF NOT EXISTS/g)).toHaveLength(1);
    expect(fonte.match(/CREATE (UNIQUE )?INDEX IF NOT EXISTS/g)).toHaveLength(4);
    expect(fonte.match(/CREATE (UNIQUE )?INDEX/g)).toHaveLength(4);
    expect(fonte).toMatch(/^BEGIN;[\s\S]*COMMIT;\s*$/m);
  });

  it("dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`)", () => {
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    for (const t of [T, I]) {
      expect(colunas(SCHEMA, t)).toBe(colunas(PRISMA, t));
      expect(indices(SCHEMA, t)).toBe(indices(PRISMA, t));
      expect(chaves(SCHEMA, t)).toBe(chaves(PRISMA, t));
    }
    const daColuna = (schema: string) => colunas(schema, "configuracoes").split("\n").find((l) => l.startsWith(`${COLUNA} `));
    expect(daColuna(SCHEMA)).toBe(daColuna(PRISMA));
  });
});
