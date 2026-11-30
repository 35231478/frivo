/**
 * Projetos / obras (O-1, PR A): o SQL de produção (prisma/sql/2027-03-12_projetos_o1.sql) rodado de verdade num
 * PostgreSQL descartável: cria SEIS tabelas, é idempotente (roda duas vezes), não mexe em mais nada — nem em perfis — e o
 * resultado é EXATAMENTE o que o Prisma espera (comparado com o schema.prisma aplicado por `prisma db push`).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-projetos-o1
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-12_projetos_o1.sql");
const POSTERIORES = ["2027-03-14_projetos_o2_planilhas.sql", "2027-03-16_projetos_o4_recebimento.sql", "2027-03-17_projetos_o4_medicoes.sql", "2027-03-18_projetos_o4_medicoes_contas.sql", "2027-03-19_projetos_o3_materiais.sql", "2027-03-20_projetos_o3_custo_real.sql", "2027-03-22_projetos_o5_diario_relatorio.sql", "2027-03-23_projetos_o5_portal.sql", "2027-03-24_projetos_o5_entrega.sql", "2027-03-25_projetos_o6_aditivos.sql"].map((f) => path.join(RAIZ, "prisma/sql", f));
const SCHEMA = `teste_projetos_sql_${process.pid}`;
const PRISMA = `teste_projetos_sql_prisma_${process.pid}`;
const TABELAS = ["projetos", "projeto_etapas", "projeto_documentos", "projeto_historico", "projeto_modelos", "projeto_modelo_etapas"] as const;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

/** O que as tabelas novas referenciam, como já existe em produção (só o necessário para as chaves) */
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
  CREATE TABLE "produtos" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "cargos" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "contas_receber" ("id" TEXT PRIMARY KEY);
  CREATE TABLE "perfis_acesso" ("id" TEXT PRIMARY KEY, "permissoes" JSONB NOT NULL);
  INSERT INTO "empresas" VALUES ('e1', 'Ventura (fictícia)');
  INSERT INTO "clientes" VALUES ('c1', 'Condomínio Aurora (fictício)');
  INSERT INTO "unidades" VALUES ('u1', 'Torre A');
  INSERT INTO "usuarios" VALUES ('us1', 'Gabriela');
  INSERT INTO "tipos_os" VALUES ('to1', 'Instalação');
  INSERT INTO "equipes" VALUES ('eq1', 'Norte');
  INSERT INTO "perfis_acesso" VALUES ('pf1', '{"pmoc": {"visualizar": true}}');
`;

const colunas = (schema: string, tabela: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ' ' || coalesce(numeric_scale::text, '-') || ' ' || coalesce(datetime_precision::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, tabela: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${tabela}' ORDER BY indexname`);
const chaves = (schema: string, tabela: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${tabela}'::regclass ORDER BY conname`);
const colunasDe = (schema: string, tabela: string) => sql(`SELECT string_agg(column_name, ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}'`);

describe.skipIf(!URL)("SQL de produção: Projetos O-1, PR A (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª vez: idempotente, não pode falhar
    // Os SQLs seguintes, na ordem de produção (a O-2 pôs "valor" em projeto_etapas): o Prisma de hoje é o de depois deles
    for (const f of POSTERIORES) psql(["-f", f]);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  }, 180_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("as seis tabelas são IDÊNTICAS às que o Prisma espera — colunas, tipos, padrões, índices e chaves", () => {
    for (const t of TABELAS) {
      expect(colunas(SCHEMA, t), t).toBe(colunas(PRISMA, t));
      expect(indices(SCHEMA, t), t).toBe(indices(PRISMA, t));
      expect(chaves(SCHEMA, t), t).toBe(chaves(PRISMA, t));
    }
  });

  it("nenhuma tabela existente ganha coluna; nenhum perfil de acesso é tocado", () => {
    for (const t of ["empresas", "clientes", "unidades", "usuarios", "tecnicos", "equipes", "tipos_os"]) expect(colunasDe(SCHEMA, t), t).toBe("id,nome");
    expect(colunasDe(SCHEMA, "orcamentos")).toBe("id,codigo");
    expect(sql(`SELECT "permissoes"::text FROM "perfis_acesso"`)).toBe(`{"pmoc": {"visualizar": true}}`);
  });

  it("o projeto nasce Em orçamento, ativo, sem sábado e domingo; o número é único por empresa", () => {
    expect(sql(`INSERT INTO "projetos" ("id", "empresa_id", "numero", "titulo", "cliente_id", "atualizado_em") VALUES ('p1', 'e1', 'OBR-1', 'Sede', 'c1', now())
      RETURNING "situacao" || '|' || "ativo" || '|' || "inclui_sabado" || '|' || "inclui_domingo"`)).toBe("EM_ORCAMENTO|true|false|false");
    expect(() => sql(`INSERT INTO "projetos" ("id", "empresa_id", "numero", "titulo", "cliente_id", "atualizado_em") VALUES ('p2', 'e1', 'OBR-1', 'Outra', 'c1', now())`)).toThrow(/projetos_empresa_id_numero_key/);
    expect(sql(`INSERT INTO "projeto_etapas" ("id", "empresa_id", "projeto_id", "ordem", "nome", "equipe_id", "tipo_os_id", "atualizado_em") VALUES ('et1', 'e1', 'p1', 1, 'Infra', 'eq1', 'to1', now())
      RETURNING "peso" || '|' || "frequencia_os"`)).toBe("0.00|UNICA");
  });

  it("apagar a equipe ou o tipo de OS só esvazia a etapa (SET NULL); apagar o projeto leva etapas, documentos e trilha", () => {
    sql(`INSERT INTO "projeto_documentos" ("id", "empresa_id", "projeto_id", "tipo", "arquivo_nome", "arquivo_tipo", "arquivo_tamanho", "enviado_por_nome", "atualizado_em") VALUES ('d1', 'e1', 'p1', 'ART', 'art.pdf', 'application/pdf', 10, 'Gabriela', now())`);
    sql(`INSERT INTO "projeto_historico" ("id", "empresa_id", "projeto_id", "usuario_nome", "acao") VALUES ('h1', 'e1', 'p1', 'Gabriela', 'CRIOU')`);
    sql(`DELETE FROM "equipes" WHERE "id" = 'eq1'; DELETE FROM "tipos_os" WHERE "id" = 'to1'`);
    expect(sql(`SELECT coalesce("equipe_id", 'null') || '|' || coalesce("tipo_os_id", 'null') FROM "projeto_etapas"`)).toBe("null|null");
    sql(`DELETE FROM "projetos" WHERE "id" = 'p1'`);
    for (const t of ["projeto_etapas", "projeto_documentos", "projeto_historico"]) expect(sql(`SELECT count(*) FROM "${t}"`), t).toBe("0");
  });

  it("é só aditivo: seis tabelas novas numa transação; sem enum, sem DROP/DELETE/UPDATE/TRUNCATE/ALTER COLUMN", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect([...fonte.matchAll(/CREATE TABLE IF NOT EXISTS "([a-z_]+)"/g)].map((m) => m[1])).toEqual([...TABELAS]);
    expect(fonte.match(/CREATE TABLE/g)).toHaveLength(6);
    expect(fonte.match(/CREATE (?:UNIQUE )?INDEX/g)?.length).toBe(fonte.match(/CREATE (?:UNIQUE )?INDEX IF NOT EXISTS/g)?.length);
    expect(fonte).toMatch(/^BEGIN;/m);
    expect(fonte).toMatch(/^COMMIT;/m);
    // "ON DELETE/ON UPDATE" das chaves estrangeiras não contam
    expect(fonte.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL|RESTRICT)/g, "")).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|perfis_acesso)\b/i);
    expect(fonte).not.toMatch(/ADD COLUMN/i);
  });
});
