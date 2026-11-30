/**
 * Projetos / obras (O-3): o SQL de produção (prisma/sql/2027-03-21_projetos_o3_apontamentos.sql) rodado de verdade num
 * PostgreSQL descartável, por cima dos SQLs anteriores da obra (a ordem de produção): a tabela dos apontamentos (o custo
 * por hora congelado na conclusão); idempotente e igual ao que o Prisma espera. Apagar a obra ou a atividade leva os
 * apontamentos dela.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-projetos-o3-apontamentos
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ANTES = ["2027-03-12_projetos_o1.sql", "2027-03-13_projetos_o1_os.sql", "2027-03-14_projetos_o2_planilhas.sql", "2027-03-15_projetos_o2_custo.sql", "2027-03-16_projetos_o4_recebimento.sql", "2027-03-17_projetos_o4_medicoes.sql", "2027-03-18_projetos_o4_medicoes_contas.sql", "2027-03-19_projetos_o3_materiais.sql", "2027-03-20_projetos_o3_custo_real.sql"].map((f) => path.join(RAIZ, "prisma/sql", f));
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-21_projetos_o3_apontamentos.sql");
const SCHEMA = `teste_projetos_o3ap_sql_${process.pid}`;
const PRISMA = `teste_projetos_o3ap_sql_prisma_${process.pid}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

const BASE = `
  CREATE TABLE IF NOT EXISTS "contas_pagar" ("id" TEXT PRIMARY KEY, "numero" TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS "pedidos_compra_interno" ("id" TEXT PRIMARY KEY, "numero" TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS "notas_compra_itens" ("id" TEXT PRIMARY KEY, "numero_item" INTEGER NOT NULL);
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "clientes" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "unidades" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "orcamentos" ("id" TEXT PRIMARY KEY, "codigo" TEXT NOT NULL);
  CREATE TABLE "tecnicos" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "equipes" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "tipos_os" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "ordens_servico" ("id" TEXT PRIMARY KEY, "numero" TEXT NOT NULL);
  INSERT INTO "empresas" VALUES ('e1', 'Ventura (fictícia)');
  INSERT INTO "clientes" VALUES ('c1', 'Condomínio Aurora (fictício)');
  CREATE TABLE "produtos" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "cargos" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  INSERT INTO "produtos" VALUES ('pr1', 'Split 12.000 BTU/h (fictício)');
  INSERT INTO "cargos" VALUES ('cg1', 'Instalador');
  CREATE TABLE "contas_receber" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "numero" TEXT NOT NULL, "valor" DECIMAL(12,2) NOT NULL);
  INSERT INTO "contas_receber" VALUES ('cr1', 'e1', 'CR-1', 100.00);
  CREATE TABLE "perfis_acesso" ("id" TEXT PRIMARY KEY, "permissoes" JSONB NOT NULL);
  INSERT INTO "perfis_acesso" VALUES ('pf1', '{"projetos": {"visualizar": true, "editar": true}}');
  INSERT INTO "pedidos_compra_interno" VALUES ('pc1', 'PCI-1');
  INSERT INTO "notas_compra_itens" VALUES ('ni1', 1);
  INSERT INTO "contas_pagar" VALUES ('cp1', 'CP-1');
  CREATE TABLE "atividades_os" ("id" TEXT PRIMARY KEY, "titulo" TEXT NOT NULL);
  INSERT INTO "atividades_os" VALUES ('a1', 'Instalação'), ('a2', 'Vácuo');
`;
const colunas = (schema: string, t: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ' ' || coalesce(numeric_scale::text, '-') || ' ' || coalesce(datetime_precision::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, t: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' ORDER BY indexname`);
const chaves = (schema: string, t: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass ORDER BY conname`);
const colunasDe = (schema: string, t: string, nomes: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ' ' || coalesce(numeric_scale::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' AND column_name IN (${nomes}) ORDER BY column_name`);
const indicesDe = (schema: string, t: string, filtro: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' AND indexname LIKE '${filtro}' ORDER BY indexname`);
const chavesDe = (schema: string, t: string, filtro: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass AND conname LIKE '${filtro}' ORDER BY conname`);

describe.skipIf(!URL)("SQL de produção: Projetos O-3 — os apontamentos de mão de obra (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    for (const f of ANTES) psql(["-f", f]);
    sql(`INSERT INTO "projetos" ("id", "empresa_id", "numero", "titulo", "cliente_id", "atualizado_em") VALUES ('p1', 'e1', 'OBR-1', 'Sede', 'c1', now()), ('p2', 'e1', 'OBR-2', 'Loja', 'c1', now())`);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª vez: idempotente
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  }, 180_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("a tabela nova é IDÊNTICA à que o Prisma espera: colunas, tipos, padrões, índices e chaves", () => {
    expect(colunas(SCHEMA, "projeto_apontamentos")).toBe(colunas(PRISMA, "projeto_apontamentos"));
    expect(indices(SCHEMA, "projeto_apontamentos")).toBe(indices(PRISMA, "projeto_apontamentos"));
    expect(chaves(SCHEMA, "projeto_apontamentos")).toBe(chaves(PRISMA, "projeto_apontamentos"));
    expect(colunasDe(SCHEMA, "projeto_apontamentos", "'horas', 'custo_hora', 'origem'")).toBe(["custo_hora numeric NO - 12 4", "horas numeric NO - 10 4", "origem text NO 'CONCLUSAO'::text - -"].join("\n"));
  });

  it("um apontamento por atividade e pessoa; apagar a atividade ou a obra leva os apontamentos", () => {
    const ins = (id: string, p: string, a: string, t: string) => sql(`INSERT INTO "projeto_apontamentos" ("id", "empresa_id", "projeto_id", "atividade_id", "tecnico_id", "horas", "custo_hora", "atualizado_em") VALUES ('${id}', 'e1', '${p}', '${a}', '${t}', 4, 20, now())`);
    ins("ap1", "p1", "a1", "rita"); ins("ap2", "p1", "a1", "bruno"); ins("ap3", "p2", "a2", "rita");
    expect(() => ins("ap4", "p1", "a1", "rita")).toThrow(/projeto_apontamentos_atividade_id_tecnico_id_key/);
    expect(sql(`SELECT "origem" FROM "projeto_apontamentos" WHERE "id" = 'ap1'`)).toBe("CONCLUSAO");
    sql(`DELETE FROM "atividades_os" WHERE "id" = 'a1'`);
    expect(sql(`SELECT string_agg("id", ',') FROM "projeto_apontamentos"`)).toBe("ap3");
    sql(`DELETE FROM "projetos" WHERE "id" = 'p2'`);
    expect(sql(`SELECT count(*) FROM "projeto_apontamentos"`)).toBe("0");
  });

  it("é só aditivo: uma tabela nova, três índices e duas chaves, numa transação; nenhuma coluna em tabela existente; nenhum perfil", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect([...fonte.matchAll(/CREATE TABLE IF NOT EXISTS "([a-z_]+)"/g)].map((m) => m[1])).toEqual(["projeto_apontamentos"]);
    expect(fonte.match(/CREATE TABLE/g)?.length).toBe(1);
    expect(fonte).not.toMatch(/ADD COLUMN/i);
    expect(fonte.match(/CREATE (?:UNIQUE )?INDEX IF NOT EXISTS/g)?.length).toBe(3);
    expect(fonte.match(/CREATE (?:UNIQUE )?INDEX/g)?.length).toBe(3);
    expect(fonte.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL|RESTRICT)/g, "")).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|perfis_acesso)\b/i);
    expect(sql(`SELECT "permissoes"::text FROM "perfis_acesso"`)).toBe(`{"projetos": {"editar": true, "visualizar": true}}`);
    expect(fonte).toMatch(/^BEGIN;/m);
    expect(fonte).toMatch(/^COMMIT;/m);
  });
});
