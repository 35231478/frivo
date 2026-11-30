/**
 * Projetos / obras (O-5, PR C): o SQL de produção (prisma/sql/2027-03-24_projetos_o5_entrega.sql) rodado de verdade num
 * PostgreSQL descartável, por cima dos SQLs anteriores da obra (a ordem de produção): a obra do equipamento, a garantia
 * da obra, as pendências e o termo de entrega; idempotente, igual ao que o Prisma espera e só aditivo.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-projetos-o5-entrega
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ANTES = ["2027-03-12_projetos_o1.sql", "2027-03-13_projetos_o1_os.sql", "2027-03-14_projetos_o2_planilhas.sql", "2027-03-15_projetos_o2_custo.sql", "2027-03-16_projetos_o4_recebimento.sql", "2027-03-17_projetos_o4_medicoes.sql", "2027-03-18_projetos_o4_medicoes_contas.sql", "2027-03-19_projetos_o3_materiais.sql", "2027-03-20_projetos_o3_custo_real.sql", "2027-03-21_projetos_o3_apontamentos.sql", "2027-03-22_projetos_o5_diario_relatorio.sql", "2027-03-23_projetos_o5_portal.sql"].map((f) => path.join(RAIZ, "prisma/sql", f));
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-24_projetos_o5_entrega.sql");
const SCHEMA = `teste_projetos_o5c_sql_${process.pid}`;
const PRISMA = `teste_projetos_o5c_sql_prisma_${process.pid}`;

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
  CREATE TABLE IF NOT EXISTS "equipamentos" ("id" TEXT PRIMARY KEY, "marca" TEXT NOT NULL, "garantia_ate" TIMESTAMP(3));
  INSERT INTO "equipamentos" VALUES ('eq1', 'Marca (fictícia)', '2029-06-30');
  INSERT INTO "usuarios" VALUES ('u1', 'Gabriela (fictícia)');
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

describe.skipIf(!URL)("SQL de produção: Projetos O-5, PR C — a entrega da obra (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    for (const f of ANTES) psql(["-f", f]);
    // A obra que já existia antes do SQL
    sql(`INSERT INTO "projetos" ("id", "empresa_id", "numero", "titulo", "cliente_id", "atualizado_em") VALUES ('p1', 'e1', 'OBR-1', 'Sede', 'c1', now()), ('p2', 'e1', 'OBR-2', 'Loja', 'c1', now())`);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª vez: idempotente
    psql(["-f", path.join(RAIZ, "prisma/sql/2027-03-25_projetos_o6_aditivos.sql")]); // O-6, depois deste
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  }, 180_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("a obra e as tabelas novas são IDÊNTICAS às que o Prisma espera: colunas, tipos, padrões, índices e chaves", () => {
    for (const t of ["projetos", "projeto_pendencias", "projeto_termos_entrega", "projeto_documentos"]) {
      expect(colunas(SCHEMA, t), t).toBe(colunas(PRISMA, t));
      expect(indices(SCHEMA, t), t).toBe(indices(PRISMA, t));
      expect(chaves(SCHEMA, t), t).toBe(chaves(PRISMA, t));
    }
    expect(colunasDe(SCHEMA, "projetos", "'garantia_meses'")).toBe("garantia_meses integer YES - 32 0");
  });

  it("o equipamento ganha a obra igual ao Prisma: a coluna, o índice e a chave (SET NULL)", () => {
    expect(colunasDe(SCHEMA, "equipamentos", "'projeto_id'")).toBe(colunasDe(PRISMA, "equipamentos", "'projeto_id'"));
    expect(indicesDe(SCHEMA, "equipamentos", "equipamentos_projeto_id%")).toBe(indicesDe(PRISMA, "equipamentos", "equipamentos_projeto_id%"));
    expect(chavesDe(SCHEMA, "equipamentos", "equipamentos_projeto_id%")).toBe(chavesDe(PRISMA, "equipamentos", "equipamentos_projeto_id%"));
    expect(chavesDe(SCHEMA, "equipamentos", "equipamentos_projeto_id%")).toMatch(/ON DELETE SET NULL/);
  });

  it("o que existia fica como estava: o equipamento sem obra e com a garantia dele; a obra sem garantia", () => {
    expect(sql(`SELECT coalesce("projeto_id", 'null') || '|' || "garantia_ate"::date FROM "equipamentos" WHERE "id" = 'eq1'`)).toBe("null|2029-06-30");
    expect(sql(`SELECT coalesce("garantia_meses"::text, 'null') FROM "projetos" WHERE "id" = 'p1'`)).toBe("null");
  });

  it("a pendência e o termo: o termo é um por obra e o token é único; apagar a obra leva os dois e solta o equipamento", () => {
    sql(`INSERT INTO "projeto_pendencias" ("id", "empresa_id", "projeto_id", "descricao", "responsavel_id", "criado_por_nome", "atualizado_em") VALUES ('pd1', 'e1', 'p1', 'Rejunte', 'u1', 'Gabriela', now())`);
    expect(sql(`SELECT "situacao" FROM "projeto_pendencias" WHERE "id" = 'pd1'`)).toBe("ABERTA");
    const termo = (id: string, p: string, token: string) => sql(`INSERT INTO "projeto_termos_entrega" ("id", "empresa_id", "projeto_id", "token", "atualizado_em") VALUES ('${id}', 'e1', '${p}', '${token}', now())`);
    termo("te1", "p1", "tk-1");
    expect(() => termo("te2", "p1", "tk-2")).toThrow(/projeto_termos_entrega_projeto_id_key/);
    expect(() => termo("te3", "p2", "tk-1")).toThrow(/projeto_termos_entrega_token_key/);
    expect(sql(`SELECT "situacao" FROM "projeto_termos_entrega" WHERE "id" = 'te1'`)).toBe("PENDENTE");
    sql(`INSERT INTO "projeto_documentos" ("id", "empresa_id", "projeto_id", "tipo", "arquivo_nome", "arquivo_tipo", "arquivo_tamanho", "enviado_por_nome", "atualizado_em") VALUES ('d1', 'e1', 'p1', 'TERMO_ENTREGA', 'termo.pdf', 'application/pdf', 10, 'Gabriela', now())`);
    sql(`UPDATE "projeto_termos_entrega" SET "documento_id" = 'd1' WHERE "id" = 'te1'`);
    sql(`DELETE FROM "projeto_documentos" WHERE "id" = 'd1'`);
    expect(sql(`SELECT coalesce("documento_id", 'null') FROM "projeto_termos_entrega" WHERE "id" = 'te1'`)).toBe("null");
    sql(`UPDATE "equipamentos" SET "projeto_id" = 'p1' WHERE "id" = 'eq1'`);
    sql(`DELETE FROM "projetos" WHERE "id" = 'p1'`);
    expect(sql(`SELECT count(*) FROM "projeto_pendencias"`)).toBe("0");
    expect(sql(`SELECT count(*) FROM "projeto_termos_entrega"`)).toBe("0");
    expect(sql(`SELECT coalesce("projeto_id", 'null') || '|' || "garantia_ate"::date FROM "equipamentos" WHERE "id" = 'eq1'`)).toBe("null|2029-06-30");
  });

  it("é só aditivo: duas colunas, duas tabelas, índices e chaves, numa transação; nenhum perfil", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect([...fonte.matchAll(/CREATE TABLE IF NOT EXISTS "([a-z_]+)"/g)].map((m) => m[1])).toEqual(["projeto_pendencias", "projeto_termos_entrega"]);
    expect(fonte.match(/CREATE TABLE/g)?.length).toBe(2);
    expect([...fonte.matchAll(/ALTER TABLE "([a-z_]+)" ADD COLUMN IF NOT EXISTS "([a-z_]+)"/g)].map((m) => `${m[1]}.${m[2]}`)).toEqual(["equipamentos.projeto_id", "projetos.garantia_meses"]);
    expect(fonte.match(/ADD COLUMN/g)?.length).toBe(2);
    expect(fonte.match(/CREATE (?:UNIQUE )?INDEX IF NOT EXISTS/g)?.length).toBe(8);
    expect(fonte.match(/CREATE (?:UNIQUE )?INDEX/g)?.length).toBe(8);
    expect(fonte.match(/IF NOT EXISTS \(SELECT 1 FROM pg_constraint/g)?.length).toBe(5);
    expect(fonte.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL|RESTRICT)/g, "").replace(/ADD COLUMN IF NOT EXISTS/g, "")).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|ADD COLUMN|perfis_acesso)\b/i);
    expect(sql(`SELECT "permissoes"::text FROM "perfis_acesso"`)).toBe(`{"projetos": {"editar": true, "visualizar": true}}`);
    expect(fonte).toMatch(/^BEGIN;/m);
    expect(fonte).toMatch(/^COMMIT;/m);
  });
});
