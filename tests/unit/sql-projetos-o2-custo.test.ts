/**
 * Projetos / obras (O-2, PR B): o SQL de produção (prisma/sql/2027-03-15_projetos_o2_custo.sql) rodado de verdade num
 * PostgreSQL descartável, por cima dos SQLs da O-1 e da O-2 (PR A) — a ordem de produção: cria TRÊS tabelas
 * ("projeto_composicoes", "projeto_composicao_itens", "projeto_capitulos_padrao"), é idempotente e o resultado é EXATAMENTE
 * o que o Prisma espera. O nome do modelo é único por empresa; apagar o modelo leva os itens; apagar o produto só solta o
 * item. Nenhum perfil muda.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-projetos-o2-custo
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ANTES = ["2027-03-12_projetos_o1.sql", "2027-03-13_projetos_o1_os.sql", "2027-03-14_projetos_o2_planilhas.sql"].map((f) => path.join(RAIZ, "prisma/sql", f));
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-15_projetos_o2_custo.sql");
const SCHEMA = `teste_projetos_o2c_sql_${process.pid}`;
const PRISMA = `teste_projetos_o2c_sql_prisma_${process.pid}`;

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
  CREATE TABLE "contas_receber" ("id" TEXT PRIMARY KEY);
  INSERT INTO "produtos" VALUES ('pr1', 'Split 12.000 BTU/h (fictício)');
  INSERT INTO "cargos" VALUES ('cg1', 'Instalador');
  CREATE TABLE "perfis_acesso" ("id" TEXT PRIMARY KEY, "permissoes" JSONB NOT NULL);
  INSERT INTO "perfis_acesso" VALUES ('pf1', '{"projetos": {"visualizar": true, "editar": true}}');
`;
const colunas = (schema: string, t: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ' ' || coalesce(numeric_scale::text, '-') || ' ' || coalesce(datetime_precision::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, t: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' ORDER BY indexname`);
const chaves = (schema: string, t: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass ORDER BY conname`);
const modelo = (id: string, empresa: string, nome: string) => `INSERT INTO "projeto_composicoes" ("id", "empresa_id", "nome", "atualizado_em") VALUES ('${id}', '${empresa}', '${nome}', now())`;
const itemModelo = (id: string, comp: string, produto: string | null) => `INSERT INTO "projeto_composicao_itens" ("id", "empresa_id", "composicao_id", "ordem", "descricao", "produto_id", "atualizado_em")
  VALUES ('${id}', 'e1', '${comp}', 1, 'Tubo de cobre', ${produto ? `'${produto}'` : "NULL"}, now())`;

describe.skipIf(!URL)("SQL de produção: Projetos O-2, PR B — modelos de composição e capítulos padrão (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    for (const f of ANTES) psql(["-f", f]);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª vez: idempotente
    // O SQL seguinte, na ordem de produção (a O-4 pôs colunas em projetos): o Prisma de hoje é o de depois dele
    psql(["-f", path.join(RAIZ, "prisma/sql/2027-03-16_projetos_o4_recebimento.sql")]);
    psql(["-f", path.join(RAIZ, "prisma/sql/2027-03-17_projetos_o4_medicoes.sql")]);
    psql(["-f", path.join(RAIZ, "prisma/sql/2027-03-18_projetos_o4_medicoes_contas.sql")]);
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

  it("as três tabelas novas são IDÊNTICAS às que o Prisma espera; as da obra continuam iguais", () => {
    for (const t of ["projeto_composicoes", "projeto_composicao_itens", "projeto_capitulos_padrao", "projeto_capitulos", "projeto_itens", "projeto_etapas", "projetos"]) {
      expect(colunas(SCHEMA, t), t).toBe(colunas(PRISMA, t));
      expect(indices(SCHEMA, t), t).toBe(indices(PRISMA, t));
      expect(chaves(SCHEMA, t), t).toBe(chaves(PRISMA, t));
    }
  });

  it("o nome do modelo é único na empresa (a outra pode repetir); apagar o produto solta o item; apagar o modelo leva os itens", () => {
    sql(modelo("m1", "e1", "Ponto de split"));
    expect(() => sql(modelo("m2", "e1", "Ponto de split"))).toThrow(/projeto_composicoes_empresa_id_nome_key/);
    sql(`INSERT INTO "empresas" VALUES ('e2', 'Outra (fictícia)')`);
    sql(modelo("m3", "e2", "Ponto de split"));
    sql(itemModelo("i1", "m1", "pr1"));
    expect(sql(`SELECT "quantidade" || '|' || "custo_unitario" FROM "projeto_composicao_itens" WHERE "id" = 'i1'`)).toBe("0.0000|0.0000");
    sql(`DELETE FROM "produtos" WHERE "id" = 'pr1'`);
    expect(sql(`SELECT coalesce("produto_id", 'null') FROM "projeto_composicao_itens" WHERE "id" = 'i1'`)).toBe("null");
    sql(`DELETE FROM "projeto_composicoes" WHERE "id" = 'm1'`);
    expect(sql(`SELECT count(*) FROM "projeto_composicao_itens"`)).toBe("0");
    expect(sql(`SELECT "ativo"::text FROM "projeto_composicoes" WHERE "id" = 'm3'`)).toBe("true");
  });

  it("é só aditivo: três tabelas numa transação; sem enum, sem coluna em tabela existente; nenhum perfil muda", () => {
    expect(sql(`SELECT "permissoes"::text FROM "perfis_acesso"`)).toBe(`{"projetos": {"editar": true, "visualizar": true}}`);
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect([...fonte.matchAll(/CREATE TABLE IF NOT EXISTS "([a-z_]+)"/g)].map((m) => m[1])).toEqual(["projeto_composicoes", "projeto_composicao_itens", "projeto_capitulos_padrao"]);
    expect(fonte.match(/CREATE (?:UNIQUE )?INDEX/g)?.length).toBe(fonte.match(/CREATE (?:UNIQUE )?INDEX IF NOT EXISTS/g)?.length);
    expect(fonte.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL|RESTRICT)/g, "")).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|ADD COLUMN|perfis_acesso)\b/i);
    expect(fonte).toMatch(/^BEGIN;/m);
    expect(fonte).toMatch(/^COMMIT;/m);
  });
});
