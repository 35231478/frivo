/**
 * FOLHA DO MÊS — o SQL de produção (prisma/sql/2027-07-21_folha_do_mes.sql) num PostgreSQL descartável, por cima de um
 * banco em uso: cria QUATRO tabelas e UMA coluna vazia, não muda nada do que existe, roda três vezes sem efeito e dá
 * exatamente o que o Prisma espera.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 60_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-21_folha_do_mes.sql");
const SCHEMA = `teste_sql_folha_mes_${process.pid}`;
const PRISMA = `teste_sql_folha_mes_prisma_${process.pid}`;
const NOVAS = ["folha_ajustes_mes", "folha_itens_fixos", "folha_vale_descontos", "folha_vales"];
const COLUNA = "beneficios_pago_em";

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "tecnicos" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas"("id") ON DELETE CASCADE, "nome" TEXT NOT NULL);
  CREATE TABLE "categorias_financeiras" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "contas_pagar" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas"("id") ON DELETE CASCADE, "numero" TEXT NOT NULL);
  CREATE TABLE "colaborador_folha" ("id" TEXT PRIMARY KEY, "colaborador_id" TEXT NOT NULL UNIQUE REFERENCES "tecnicos"("id") ON DELETE CASCADE, "vale_alimentacao" DECIMAL(12,2));
  INSERT INTO "empresas" VALUES ('e1', 'Clima Total'), ('e2', 'Outra');
  INSERT INTO "tecnicos" VALUES ('t1', 'e1', 'João'), ('t2', 'e2', 'Zé');
  INSERT INTO "categorias_financeiras" VALUES ('g1', 'Gratificações e Benefícios');
  INSERT INTO "contas_pagar" VALUES ('p1', 'e1', 'CP-1'), ('p2', 'e1', 'CP-2'), ('p3', 'e2', 'CP-1');
  INSERT INTO "colaborador_folha" VALUES ('f1', 't1', 450.00);
`;
const colunas = (schema: string, tabela: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(character_maximum_length::text, '-') || ' ' || coalesce(datetime_precision::text, '-') || ' ' || coalesce(numeric_precision::text, '-') || ',' || coalesce(numeric_scale::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, tabela: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${tabela}' ORDER BY indexname`);
const chaves = (schema: string, tabela: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${tabela}'::regclass ORDER BY conname`);
const tabelas = () => sql(`SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`).split(",");
const linhas = (tabela: string) => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM "${tabela}" t`);
const retrato = (lista: string[]) => lista.map((t) => `${t}\n${colunas(SCHEMA, t)}\n${indices(SCHEMA, t)}\n${chaves(SCHEMA, t)}\n${linhas(t)}`).join("\n=====\n");
/** A coluna nova fora da comparação: o resto de colaborador_folha precisa ficar igual */
const semNova = (t: string) => t.split("\n").filter((l) => !l.startsWith(`${COLUNA} `)).join("\n").replace("(f1,t1,450.00,)", "(f1,t1,450.00)");

describe.skipIf(!URL)("SQL de produção: folha do mês (PostgreSQL real)", () => {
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

  it("cria QUATRO tabelas vazias e UMA coluna vazia, e mais nada", () => {
    expect(tabelas()).toEqual([...antes.tabelas, ...NOVAS].sort());
    expect(semNova(retrato(antes.tabelas))).toBe(antes.existentes);
    for (const t of NOVAS) expect(sql(`SELECT count(*) FROM "${t}"`)).toBe("0");
  });

  it("um vale por conta, um desconto por mês e um ajuste por mês; de novo, o banco recusa", () => {
    const vale = (id: string, conta: string) => sql(`INSERT INTO "folha_vales" ("id","empresa_id","colaborador_id","conta_pagar_id","data","competencia","criado_por_nome") VALUES ('${id}','e1','t1','${conta}','2026-11-10','2026-11','Ana')`);
    vale("v1", "p1"); vale("v2", "p2");
    expect(() => vale("v3", "p1")).toThrow(/folha_vales_conta_pagar_id_key/);
    const desconto = (id: string, mes: string) => sql(`INSERT INTO "folha_vale_descontos" ("id","empresa_id","vale_id","colaborador_id","competencia","valor") VALUES ('${id}','e1','v1','t1','${mes}',100)`);
    desconto("d1", "2026-11"); desconto("d2", "2026-12");
    expect(() => desconto("d3", "2026-11")).toThrow(/folha_vale_descontos_vale_id_competencia_key/);
    const ajuste = (id: string, ref: string) => sql(`INSERT INTO "folha_ajustes_mes" ("id","empresa_id","colaborador_id","competencia","tipo","referencia","criado_por_nome") VALUES ('${id}','e1','t1','2026-11','ITEM_FORA','${ref}','Ana')`);
    ajuste("a1", "i1"); ajuste("a2", "i2");
    expect(() => ajuste("a3", "i1")).toThrow(/folha_ajustes_mes_colaborador_id/);
    sql(`INSERT INTO "folha_itens_fixos" ("id","empresa_id","colaborador_id","nome","valor","categoria_id","criado_por_nome") VALUES ('i1','e1','t1','Assiduidade',150,'g1','Ana')`);
  });

  it("é IDEMPOTENTE: rodar de novo (três vezes), com vale lançado, não muda nada", () => {
    const depois = retrato(tabelas());
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect(retrato(tabelas())).toBe(depois);
  });

  it("a categoria apagada solta o item; a conta apagada leva o vale e os descontos dele", () => {
    sql(`DELETE FROM "categorias_financeiras"`);
    expect(sql(`SELECT coalesce("categoria_id", '-') FROM "folha_itens_fixos"`)).toBe("-");
    sql(`DELETE FROM "contas_pagar" WHERE "id" = 'p1'`);
    expect(sql(`SELECT string_agg("id", ',') FROM "folha_vales"`)).toBe("v2");
    expect(sql(`SELECT count(*) FROM "folha_vale_descontos"`)).toBe("0");
  });

  it("o arquivo só ACRESCENTA, cada comando com a sua guarda", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(fonte).not.toMatch(/CREATE TYPE|ALTER TYPE|DROP |TRUNCATE|DELETE FROM|UPDATE "|ALTER COLUMN|RENAME|INSERT /);
    expect(fonte.match(/CREATE TABLE IF NOT EXISTS/g)).toHaveLength(4);
    expect(fonte.match(/CREATE TABLE/g)).toHaveLength(4);
    expect(fonte.match(/ALTER TABLE/g)).toHaveLength(1);
    expect(fonte.match(/ADD COLUMN IF NOT EXISTS/g)).toHaveLength(1);
    expect(fonte.match(/CREATE (UNIQUE )?INDEX/g)!.length).toBe(fonte.match(/CREATE (UNIQUE )?INDEX IF NOT EXISTS/g)!.length);
    expect(fonte).toMatch(/^BEGIN;[\s\S]*COMMIT;\s*$/m);
  });

  it("dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`)", () => {
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    for (const t of NOVAS) {
      expect(colunas(SCHEMA, t)).toBe(colunas(PRISMA, t));
      expect(indices(SCHEMA, t)).toBe(indices(PRISMA, t));
      expect(chaves(SCHEMA, t)).toBe(chaves(PRISMA, t));
    }
    const daColuna = (schema: string) => colunas(schema, "colaborador_folha").split("\n").find((l) => l.startsWith(`${COLUNA} `));
    expect(daColuna(SCHEMA)).toBe(daColuna(PRISMA));
  });
});
