/**
 * Projetos / obras (O-6, PR A): o SQL de produção (prisma/sql/2027-03-25_projetos_o6_aditivos.sql) rodado de verdade num
 * PostgreSQL descartável, por cima dos SQLs anteriores da obra (a ordem de produção): os aditivos, as linhas e a trilha, e
 * a chave da coluna "aditivo_id" que já existia em "projeto_itens"; idempotente, igual ao que o Prisma espera e só aditivo.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-projetos-o6-aditivos
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ANTES = ["2027-03-12_projetos_o1.sql", "2027-03-13_projetos_o1_os.sql", "2027-03-14_projetos_o2_planilhas.sql", "2027-03-15_projetos_o2_custo.sql", "2027-03-16_projetos_o4_recebimento.sql", "2027-03-17_projetos_o4_medicoes.sql", "2027-03-18_projetos_o4_medicoes_contas.sql", "2027-03-19_projetos_o3_materiais.sql", "2027-03-20_projetos_o3_custo_real.sql", "2027-03-21_projetos_o3_apontamentos.sql", "2027-03-22_projetos_o5_diario_relatorio.sql", "2027-03-23_projetos_o5_portal.sql", "2027-03-24_projetos_o5_entrega.sql"].map((f) => path.join(RAIZ, "prisma/sql", f));
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-25_projetos_o6_aditivos.sql");
const SCHEMA = `teste_projetos_o6a_sql_${process.pid}`;
const PRISMA = `teste_projetos_o6a_sql_prisma_${process.pid}`;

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

describe.skipIf(!URL)("SQL de produção: Projetos O-6, PR A — os aditivos do contrato (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    for (const f of ANTES) psql(["-f", f]);
    // A obra e a planilha que já existiam antes do SQL (o item sem aditivo, como toda linha de produção)
    sql(`INSERT INTO "projetos" ("id", "empresa_id", "numero", "titulo", "cliente_id", "atualizado_em") VALUES ('p1', 'e1', 'OBR-1', 'Sede', 'c1', now())`);
    sql(`INSERT INTO "projeto_capitulos" ("id", "empresa_id", "projeto_id", "planilha", "ordem", "nome", "atualizado_em") VALUES ('k1', 'e1', 'p1', 'CONTRATO', 1, 'Dutos', now())`);
    sql(`INSERT INTO "projeto_itens" ("id", "empresa_id", "projeto_id", "capitulo_id", "planilha", "ordem", "descricao", "quantidade", "valor_unitario", "atualizado_em") VALUES ('i1', 'e1', 'p1', 'k1', 'CONTRATO', 1, 'Duto', 120, 250, now())`);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª vez: idempotente
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  }, 180_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("as tabelas novas e a planilha são IDÊNTICAS às que o Prisma espera: colunas, tipos, padrões, índices e chaves", () => {
    for (const t of ["projeto_aditivos", "projeto_aditivo_itens", "projeto_aditivo_eventos", "projeto_itens", "projetos", "projeto_documentos", "projeto_etapas"]) {
      expect(colunas(SCHEMA, t), t).toBe(colunas(PRISMA, t));
      expect(indices(SCHEMA, t), t).toBe(indices(PRISMA, t));
      expect(chaves(SCHEMA, t), t).toBe(chaves(PRISMA, t));
    }
    expect(chavesDe(SCHEMA, "projeto_itens", "projeto_itens_aditivo_id%")).toMatch(/ON DELETE SET NULL/);
  });

  it("o que existia fica como estava: o item sem aditivo, com a quantidade e o preço", () => {
    expect(sql(`SELECT coalesce("aditivo_id", 'null') || '|' || "origem" || '|' || "quantidade" || '|' || "valor_unitario" FROM "projeto_itens" WHERE "id" = 'i1'`)).toBe("null|CONTRATO|120.0000|250.0000");
  });

  it("o aditivo: número único por obra, token único; apagar o aditivo solta o item; apagar a obra leva tudo", () => {
    const aditivo = (id: string, n: number, token: string) => sql(`INSERT INTO "projeto_aditivos" ("id", "empresa_id", "projeto_id", "numero", "data", "motivo", "tipos", "token_publico", "atualizado_em") VALUES ('${id}', 'e1', 'p1', ${n}, '2027-02-10', 'Mais dutos', 'VALOR', '${token}', now())`);
    aditivo("a1", 1, "tk-1");
    expect(() => aditivo("a2", 1, "tk-2")).toThrow(/projeto_aditivos_projeto_id_numero_key/);
    expect(() => aditivo("a3", 2, "tk-1")).toThrow(/projeto_aditivos_token_publico_key/);
    expect(sql(`SELECT "situacao" || '|' || "valor" FROM "projeto_aditivos" WHERE "id" = 'a1'`)).toBe("RASCUNHO|0.00");
    sql(`INSERT INTO "projeto_aditivo_itens" ("id", "empresa_id", "aditivo_id", "ordem", "tipo", "item_id", "descricao", "quantidade", "valor_unitario") VALUES ('l1', 'e1', 'a1', 0, 'ALTERACAO', 'i1', 'Duto', 30, 250)`);
    sql(`INSERT INTO "projeto_aditivo_eventos" ("id", "empresa_id", "aditivo_id", "usuario_nome", "acao") VALUES ('ev1', 'e1', 'a1', 'Gabriela', 'Criou')`);
    sql(`UPDATE "projeto_itens" SET "aditivo_id" = 'a1', "origem" = 'ADITIVO' WHERE "id" = 'i1'`);
    expect(() => sql(`UPDATE "projeto_itens" SET "aditivo_id" = 'nao-existe' WHERE "id" = 'i1'`)).toThrow(/projeto_itens_aditivo_id_fkey/);
    sql(`DELETE FROM "projeto_aditivos" WHERE "id" = 'a1'`);
    expect(sql(`SELECT coalesce("aditivo_id", 'null') FROM "projeto_itens" WHERE "id" = 'i1'`)).toBe("null");
    expect(sql(`SELECT count(*) FROM "projeto_aditivo_itens"`)).toBe("0");
    expect(sql(`SELECT count(*) FROM "projeto_aditivo_eventos"`)).toBe("0");
    aditivo("a4", 1, "tk-4");
    sql(`DELETE FROM "projetos" WHERE "id" = 'p1'`);
    expect(sql(`SELECT count(*) FROM "projeto_aditivos"`)).toBe("0");
  });

  it("é só aditivo: três tabelas, índices e chaves, numa transação; nenhuma coluna em tabela existente; nenhum perfil", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect([...fonte.matchAll(/CREATE TABLE IF NOT EXISTS "([a-z_]+)"/g)].map((m) => m[1])).toEqual(["projeto_aditivos", "projeto_aditivo_itens", "projeto_aditivo_eventos"]);
    expect(fonte.match(/CREATE TABLE/g)?.length).toBe(3);
    expect(fonte.match(/ADD COLUMN/g)).toBeNull();
    expect(fonte.match(/CREATE (?:UNIQUE )?INDEX IF NOT EXISTS/g)?.length).toBe(9);
    expect(fonte.match(/CREATE (?:UNIQUE )?INDEX/g)?.length).toBe(9);
    expect(fonte.match(/IF NOT EXISTS \(SELECT 1 FROM pg_constraint/g)?.length).toBe(7);
    expect(fonte.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL|RESTRICT)/g, "")).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|ADD COLUMN|perfis_acesso)\b/i);
    expect(sql(`SELECT "permissoes"::text FROM "perfis_acesso"`)).toBe(`{"projetos": {"editar": true, "visualizar": true}}`);
    expect(fonte).toMatch(/^BEGIN;/m);
    expect(fonte).toMatch(/^COMMIT;/m);
  });
});
