/**
 * Projetos / obras (O-4, PR B): o SQL de produção (prisma/sql/2027-03-17_projetos_o4_medicoes.sql) rodado de verdade num
 * PostgreSQL descartável, por cima dos SQLs da O-1, da O-2 e da O-4 PR A (a ordem de produção): colunas opcionais em
 * "projetos" (a assinatura nasce false), as tabelas "projeto_medicoes", "projeto_medicao_itens" e "projeto_medicao_eventos";
 * idempotente e igual ao que o Prisma espera. Apagar a obra apaga as medições; apagar o documento só solta a aprovação;
 * apagar o item da planilha só solta a linha da medição.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-projetos-o4-medicoes
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ANTES = ["2027-03-12_projetos_o1.sql", "2027-03-13_projetos_o1_os.sql", "2027-03-14_projetos_o2_planilhas.sql", "2027-03-15_projetos_o2_custo.sql", "2027-03-16_projetos_o4_recebimento.sql"].map((f) => path.join(RAIZ, "prisma/sql", f));
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-17_projetos_o4_medicoes.sql");
const SCHEMA = `teste_projetos_o4b_sql_${process.pid}`;
const PRISMA = `teste_projetos_o4b_sql_prisma_${process.pid}`;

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
const NOVAS_P = "'medicao_periodicidade','medicao_dias_vencimento','retencao_percentual','medicao_assinatura'";
const TABELAS = ["projeto_medicoes", "projeto_medicao_itens", "projeto_medicao_eventos"];
const colunasDe = (schema: string, t: string, nomes: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ' ' || coalesce(numeric_scale::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' AND column_name IN (${nomes}) ORDER BY column_name`);
const indicesDe = (schema: string, t: string, filtro: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' AND indexname LIKE '${filtro}' ORDER BY indexname`);
const chavesDe = (schema: string, t: string, filtro: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass AND conname LIKE '${filtro}' ORDER BY conname`);

describe.skipIf(!URL)("SQL de produção: Projetos O-4, PR B — medições (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    for (const f of ANTES) psql(["-f", f]);
    sql(`INSERT INTO "projetos" ("id", "empresa_id", "numero", "titulo", "cliente_id", "atualizado_em") VALUES ('p1', 'e1', 'OBR-1', 'Sede', 'c1', now())`);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª vez: idempotente
    psql(["-f", path.join(RAIZ, "prisma/sql/2027-03-19_projetos_o3_materiais.sql")]);
    psql(["-f", path.join(RAIZ, "prisma/sql/2027-03-20_projetos_o3_custo_real.sql")]);
    psql(["-f", path.join(RAIZ, "prisma/sql/2027-03-22_projetos_o5_diario_relatorio.sql")]);
    psql(["-f", path.join(RAIZ, "prisma/sql/2027-03-23_projetos_o5_portal.sql")]);
    psql(["-f", path.join(RAIZ, "prisma/sql/2027-03-24_projetos_o5_entrega.sql")]);
    psql(["-f", path.join(RAIZ, "prisma/sql/2027-03-25_projetos_o6_aditivos.sql")]);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  }, 180_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("as colunas, as tabelas, os índices e as chaves novos são IDÊNTICOS aos do Prisma", () => {
    expect(colunasDe(SCHEMA, "projetos", NOVAS_P)).toBe(colunasDe(PRISMA, "projetos", NOVAS_P));
    for (const t of TABELAS) {
      expect(colunas(SCHEMA, t), t).toBe(colunas(PRISMA, t));
      expect(indices(SCHEMA, t), t).toBe(indices(PRISMA, t));
      expect(chaves(SCHEMA, t), t).toBe(chaves(PRISMA, t));
    }
  });

  it("a obra que já existia fica sem retenção, sem periodicidade e sem assinatura", () => {
    expect(sql(`SELECT coalesce("medicao_periodicidade", 'null') || '|' || coalesce("medicao_dias_vencimento"::text, 'null') || '|' || coalesce("retencao_percentual"::text, 'null') || '|' || "medicao_assinatura" FROM "projetos" WHERE "id" = 'p1'`)).toBe("null|null|null|false");
  });

  it("apagar o documento solta a aprovação; apagar o item solta a linha; apagar a obra apaga as medições, as linhas e a trilha", () => {
    sql(`INSERT INTO "projeto_documentos" ("id", "empresa_id", "projeto_id", "tipo", "arquivo_nome", "arquivo_tipo", "arquivo_tamanho", "enviado_por_nome", "atualizado_em") VALUES ('d1', 'e1', 'p1', 'OUTRO', 'aprovacao.pdf', 'application/pdf', 10, 'Gabriela', now())`);
    sql(`INSERT INTO "projeto_capitulos" ("id", "empresa_id", "projeto_id", "planilha", "ordem", "nome", "atualizado_em") VALUES ('k1', 'e1', 'p1', 'CONTRATO', 1, 'Dutos', now())`);
    sql(`INSERT INTO "projeto_itens" ("id", "empresa_id", "projeto_id", "capitulo_id", "planilha", "ordem", "descricao", "quantidade", "valor_unitario", "atualizado_em") VALUES ('i1', 'e1', 'p1', 'k1', 'CONTRATO', 1, 'Duto', 120, 250, now())`);
    sql(`INSERT INTO "projeto_medicoes" ("id", "empresa_id", "projeto_id", "numero", "periodo_inicio", "periodo_fim", "base", "token_publico", "aprovacao_documento_id", "atualizado_em") VALUES ('m1', 'e1', 'p1', 1, '2027-01-01', '2027-01-31', 'PLANILHA', 'tok-ficticio-000000000001', 'd1', now())`);
    sql(`INSERT INTO "projeto_medicao_itens" ("id", "empresa_id", "medicao_id", "ordem", "item_id", "descricao", "quantidade_contratada", "valor_unitario") VALUES ('mi1', 'e1', 'm1', 1, 'i1', 'Duto', 120, 250)`);
    sql(`INSERT INTO "projeto_medicao_eventos" ("id", "empresa_id", "medicao_id", "usuario_nome", "acao") VALUES ('ev1', 'e1', 'm1', 'Gabriela', 'Criou')`);
    expect(sql(`SELECT "situacao" || '|' || "valor_bruto" || '|' || "medicao_id" FROM "projeto_medicoes" JOIN "projeto_medicao_itens" ON "medicao_id" = "projeto_medicoes"."id"`)).toBe("RASCUNHO|0.00|m1");
    // número da medição é único por obra; o token também
    expect(() => sql(`INSERT INTO "projeto_medicoes" ("id", "empresa_id", "projeto_id", "numero", "periodo_inicio", "periodo_fim", "base", "token_publico", "atualizado_em") VALUES ('m2', 'e1', 'p1', 1, '2027-02-01', '2027-02-28', 'PLANILHA', 'tok-ficticio-000000000002', now())`)).toThrow();
    sql(`DELETE FROM "projeto_documentos" WHERE "id" = 'd1'`);
    expect(sql(`SELECT coalesce("aprovacao_documento_id", 'null') FROM "projeto_medicoes" WHERE "id" = 'm1'`)).toBe("null");
    sql(`DELETE FROM "projeto_itens" WHERE "id" = 'i1'`);
    expect(sql(`SELECT coalesce("item_id", 'null') || '|' || "descricao" FROM "projeto_medicao_itens" WHERE "id" = 'mi1'`)).toBe("null|Duto");
    sql(`DELETE FROM "projetos" WHERE "id" = 'p1'`);
    expect(sql(`SELECT (SELECT count(*) FROM "projeto_medicoes") + (SELECT count(*) FROM "projeto_medicao_itens") + (SELECT count(*) FROM "projeto_medicao_eventos")`)).toBe("0");
  });

  it("é só aditivo: três tabelas, colunas novas (a NOT NULL com padrão), numa transação; nenhum perfil", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect([...fonte.matchAll(/CREATE TABLE IF NOT EXISTS "([a-z_]+)"/g)].map((m) => m[1])).toEqual(TABELAS);
    expect([...fonte.matchAll(/ADD COLUMN IF NOT EXISTS "([a-z_]+)"/g)].map((m) => m[1])).toEqual(["medicao_periodicidade", "medicao_dias_vencimento", "retencao_percentual", "medicao_assinatura"]);
    expect(fonte.match(/ADD COLUMN/g)?.length).toBe(4);
    expect(fonte).toMatch(/"medicao_assinatura" BOOLEAN NOT NULL DEFAULT false/);
    expect(fonte.match(/CREATE (?:UNIQUE )?INDEX/g)?.length).toBe(fonte.match(/CREATE (?:UNIQUE )?INDEX IF NOT EXISTS/g)?.length);
    expect(fonte.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL|RESTRICT)/g, "").replace(/ADD COLUMN IF NOT EXISTS/g, "")).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|ADD COLUMN|perfis_acesso)\b/i);
    expect(fonte).toMatch(/^BEGIN;/m);
    expect(fonte).toMatch(/^COMMIT;/m);
  });
});
