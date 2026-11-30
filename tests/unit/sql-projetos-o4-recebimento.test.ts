/**
 * Projetos / obras (O-4, PR A): o SQL de produção (prisma/sql/2027-03-16_projetos_o4_recebimento.sql) rodado de verdade
 * num PostgreSQL descartável, por cima dos SQLs da O-1 e da O-2 (a ordem de produção): colunas opcionais em "projetos"
 * (a forma de faturamento nasce SERVICO em toda obra) e em "contas_receber" (a conta que já existe fica sem obra), a
 * tabela "projeto_parcelas"; idempotente e igual ao que o Prisma espera nas colunas, índices e chaves novos. Apagar a
 * obra apaga as linhas do plano e só solta as contas (o financeiro não perde conta).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-projetos-o4-recebimento
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ANTES = ["2027-03-12_projetos_o1.sql", "2027-03-13_projetos_o1_os.sql", "2027-03-14_projetos_o2_planilhas.sql", "2027-03-15_projetos_o2_custo.sql"].map((f) => path.join(RAIZ, "prisma/sql", f));
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-16_projetos_o4_recebimento.sql");
const SCHEMA = `teste_projetos_o4a_sql_${process.pid}`;
const PRISMA = `teste_projetos_o4a_sql_prisma_${process.pid}`;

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
  CREATE TABLE IF NOT EXISTS "equipamentos" ("id" TEXT PRIMARY KEY, "marca" TEXT NOT NULL);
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
`;
const colunas = (schema: string, t: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ' ' || coalesce(numeric_scale::text, '-') || ' ' || coalesce(datetime_precision::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, t: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' ORDER BY indexname`);
const chaves = (schema: string, t: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass ORDER BY conname`);
const NOVAS_CR = "'projeto_id','projeto_parcela_id','projeto_documento'";
const NOVAS_P = "'plano_recebimento','faturamento','divisao_tipo','divisao_materiais'";
const colunasDe = (schema: string, t: string, nomes: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ' ' || coalesce(numeric_scale::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' AND column_name IN (${nomes}) ORDER BY column_name`);
const indicesDe = (schema: string, t: string, filtro: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' AND indexname LIKE '${filtro}' ORDER BY indexname`);
const chavesDe = (schema: string, t: string, filtro: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass AND conname LIKE '${filtro}' ORDER BY conname`);

describe.skipIf(!URL)("SQL de produção: Projetos O-4, PR A — plano de recebimento (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    for (const f of ANTES) psql(["-f", f]);
    sql(`INSERT INTO "projetos" ("id", "empresa_id", "numero", "titulo", "cliente_id", "atualizado_em") VALUES ('p1', 'e1', 'OBR-1', 'Sede', 'c1', now())`);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª vez: idempotente
    // Os SQLs posteriores (O-4 PR B e PR C), na ordem de produção: o banco comparado é o de hoje
    for (const f of ["2027-03-17_projetos_o4_medicoes.sql", "2027-03-18_projetos_o4_medicoes_contas.sql", "2027-03-19_projetos_o3_materiais.sql", "2027-03-20_projetos_o3_custo_real.sql", "2027-03-22_projetos_o5_diario_relatorio.sql", "2027-03-23_projetos_o5_portal.sql", "2027-03-24_projetos_o5_entrega.sql", "2027-03-25_projetos_o6_aditivos.sql"]) psql(["-f", path.join(RAIZ, "prisma/sql", f)]);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  }, 180_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("as colunas, a tabela, os índices e as chaves novos são IDÊNTICOS aos do Prisma", () => {
    expect(colunasDe(SCHEMA, "projetos", NOVAS_P)).toBe(colunasDe(PRISMA, "projetos", NOVAS_P));
    expect(colunasDe(SCHEMA, "contas_receber", NOVAS_CR)).toBe(colunasDe(PRISMA, "contas_receber", NOVAS_CR));
    expect(colunas(SCHEMA, "projeto_parcelas")).toBe(colunas(PRISMA, "projeto_parcelas"));
    expect(indices(SCHEMA, "projeto_parcelas")).toBe(indices(PRISMA, "projeto_parcelas"));
    expect(chaves(SCHEMA, "projeto_parcelas")).toBe(chaves(PRISMA, "projeto_parcelas"));
    expect(indicesDe(SCHEMA, "contas_receber", "%projeto%")).toBe(indicesDe(PRISMA, "contas_receber", "%projeto%"));
    expect(chavesDe(SCHEMA, "contas_receber", "%projeto%")).toBe(chavesDe(PRISMA, "contas_receber", "%projeto%"));
  });

  it("a obra que já existia nasce 'tudo como serviço', sem plano; a conta que já existia fica sem obra", () => {
    expect(sql(`SELECT "faturamento" || '|' || coalesce("plano_recebimento", 'null') FROM "projetos" WHERE "id" = 'p1'`)).toBe("SERVICO|null");
    expect(sql(`SELECT coalesce("projeto_id", 'null') || '|' || "valor" FROM "contas_receber" WHERE "id" = 'cr1'`)).toBe("null|100.00");
  });

  it("apagar a obra apaga as linhas do plano e só solta as contas", () => {
    sql(`INSERT INTO "projeto_parcelas" ("id", "empresa_id", "projeto_id", "tipo", "ordem", "vencimento", "valor", "atualizado_em") VALUES ('l1', 'e1', 'p1', 'ENTRADA', 1, '2026-12-05', 145950.00, now())`);
    sql(`UPDATE "contas_receber" SET "projeto_id" = 'p1', "projeto_parcela_id" = 'l1', "projeto_documento" = 'SERVICO' WHERE "id" = 'cr1'`);
    sql(`DELETE FROM "projetos" WHERE "id" = 'p1'`);
    expect(sql(`SELECT count(*) FROM "projeto_parcelas"`)).toBe("0");
    expect(sql(`SELECT coalesce("projeto_id", 'null') || '|' || coalesce("projeto_parcela_id", 'null') || '|' || "projeto_documento" FROM "contas_receber" WHERE "id" = 'cr1'`)).toBe("null|null|SERVICO");
  });

  it("é só aditivo: uma tabela, colunas novas (a NOT NULL com padrão), numa transação; nenhum perfil", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect([...fonte.matchAll(/CREATE TABLE IF NOT EXISTS "([a-z_]+)"/g)].map((m) => m[1])).toEqual(["projeto_parcelas"]);
    expect([...fonte.matchAll(/ADD COLUMN IF NOT EXISTS "([a-z_]+)"/g)].map((m) => m[1])).toEqual(["plano_recebimento", "faturamento", "divisao_tipo", "divisao_materiais", "projeto_id", "projeto_parcela_id", "projeto_documento"]);
    expect(fonte.match(/ADD COLUMN/g)?.length).toBe(7);
    expect(fonte).toMatch(/"faturamento" TEXT NOT NULL DEFAULT 'SERVICO'/);
    expect(fonte.match(/CREATE (?:UNIQUE )?INDEX/g)?.length).toBe(fonte.match(/CREATE (?:UNIQUE )?INDEX IF NOT EXISTS/g)?.length);
    expect(fonte.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL|RESTRICT)/g, "").replace(/ADD COLUMN IF NOT EXISTS/g, "")).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|ADD COLUMN|perfis_acesso)\b/i);
    expect(fonte).toMatch(/^BEGIN;/m);
    expect(fonte).toMatch(/^COMMIT;/m);
  });
});
