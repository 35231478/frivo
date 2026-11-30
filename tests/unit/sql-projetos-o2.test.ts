/**
 * Projetos / obras (O-2, PR A): o SQL de produção (prisma/sql/2027-03-14_projetos_o2_planilhas.sql) rodado de verdade num
 * PostgreSQL descartável, por cima dos SQLs da O-1 (a ordem de produção): cria DUAS tabelas ("projeto_capitulos",
 * "projeto_itens") e UMA coluna opcional ("projeto_etapas"."valor"), é idempotente e o resultado é EXATAMENTE o que o
 * Prisma espera. Apagar a obra leva as planilhas; apagar o capítulo leva os itens; apagar a etapa, o produto ou a função
 * só solta o item. A origem do item nasce "CONTRATO".
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-projetos-o2
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const O1 = ["2027-03-12_projetos_o1.sql", "2027-03-13_projetos_o1_os.sql"].map((f) => path.join(RAIZ, "prisma/sql", f));
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-14_projetos_o2_planilhas.sql");
const SCHEMA = `teste_projetos_o2_sql_${process.pid}`;
const PRISMA = `teste_projetos_o2_sql_prisma_${process.pid}`;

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
`;
const colunas = (schema: string, t: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ' ' || coalesce(numeric_scale::text, '-') || ' ' || coalesce(datetime_precision::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, t: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' ORDER BY indexname`);
const chaves = (schema: string, t: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass ORDER BY conname`);
const cap = (id: string, planilha = "CONTRATO") => `INSERT INTO "projeto_capitulos" ("id", "empresa_id", "projeto_id", "planilha", "ordem", "nome", "atualizado_em") VALUES ('${id}', 'e1', 'p1', '${planilha}', 1, 'Equipamentos', now())`;
const item = (id: string, capitulo: string, extra = "") => `INSERT INTO "projeto_itens" ("id", "empresa_id", "projeto_id", "capitulo_id", "planilha", "ordem", "descricao", "atualizado_em"${extra ? ', "etapa_id", "produto_id", "cargo_id"' : ""})
  VALUES ('${id}', 'e1', 'p1', '${capitulo}', 'CONTRATO', 1, 'Split', now()${extra})`;

describe.skipIf(!URL)("SQL de produção: Projetos O-2, PR A — as planilhas da obra (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    for (const f of O1) psql(["-f", f]);
    sql(`INSERT INTO "projetos" ("id", "empresa_id", "numero", "titulo", "cliente_id", "atualizado_em") VALUES ('p1', 'e1', 'OBR-1', 'Sede', 'c1', now());
      INSERT INTO "projeto_etapas" ("id", "empresa_id", "projeto_id", "ordem", "nome", "atualizado_em") VALUES ('et1', 'e1', 'p1', 1, 'Instalação', now())`);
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

  it("as tabelas novas são IDÊNTICAS às que o Prisma espera; as da O-1 continuam iguais (com a coluna nova da etapa)", () => {
    for (const t of ["projeto_capitulos", "projeto_itens", "projeto_etapas", "projetos", "projeto_os"]) {
      expect(colunas(SCHEMA, t), t).toBe(colunas(PRISMA, t));
      expect(indices(SCHEMA, t), t).toBe(indices(PRISMA, t));
      expect(chaves(SCHEMA, t), t).toBe(chaves(PRISMA, t));
    }
    // a etapa que já existia continua lá, com o valor vazio
    expect(sql(`SELECT "nome" || '|' || coalesce("valor"::text, 'null') FROM "projeto_etapas" WHERE "id" = 'et1'`)).toBe("Instalação|null");
  });

  it("o item nasce com a origem CONTRATO e quantidade e valor zero; apagar etapa, produto ou função só solta o item", () => {
    sql(cap("c1"));
    sql(item("i1", "c1", ", 'et1', 'pr1', 'cg1'"));
    expect(sql(`SELECT "origem" || '|' || "quantidade" || '|' || "valor_unitario" || '|' || coalesce("aditivo_id", 'null') FROM "projeto_itens" WHERE "id" = 'i1'`)).toBe("CONTRATO|0.0000|0.0000|null");
    sql(`DELETE FROM "projeto_etapas" WHERE "id" = 'et1'; DELETE FROM "produtos" WHERE "id" = 'pr1'; DELETE FROM "cargos" WHERE "id" = 'cg1'`);
    expect(sql(`SELECT coalesce("etapa_id", 'null') || '|' || coalesce("produto_id", 'null') || '|' || coalesce("cargo_id", 'null') FROM "projeto_itens" WHERE "id" = 'i1'`)).toBe("null|null|null");
  });

  it("apagar o capítulo leva os itens; apagar a obra leva as planilhas", () => {
    sql(cap("c2")); sql(item("i2", "c2")); sql(cap("c3", "CUSTO")); sql(item("i3", "c3"));
    sql(`DELETE FROM "projeto_capitulos" WHERE "id" = 'c2'`);
    expect(sql(`SELECT count(*) FROM "projeto_itens" WHERE "id" = 'i2'`)).toBe("0");
    sql(`DELETE FROM "projetos" WHERE "id" = 'p1'`);
    expect(sql(`SELECT (SELECT count(*) FROM "projeto_capitulos") + (SELECT count(*) FROM "projeto_itens")`)).toBe("0");
  });

  it("é só aditivo: duas tabelas e uma coluna opcional numa transação; sem enum, sem mudar coluna nem linha", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect([...fonte.matchAll(/CREATE TABLE IF NOT EXISTS "([a-z_]+)"/g)].map((m) => m[1])).toEqual(["projeto_capitulos", "projeto_itens"]);
    expect([...fonte.matchAll(/ADD COLUMN IF NOT EXISTS "([a-z_]+)" ([A-Z0-9(),]+);/g)].map((m) => `${m[1]} ${m[2]}`)).toEqual(["valor DECIMAL(14,2)"]);
    expect(fonte.match(/ADD COLUMN/g)?.length).toBe(1);
    expect(fonte).not.toMatch(/NOT NULL;\s*$/m); // a coluna nova é opcional
    expect(fonte.match(/CREATE (?:UNIQUE )?INDEX/g)?.length).toBe(fonte.match(/CREATE (?:UNIQUE )?INDEX IF NOT EXISTS/g)?.length);
    expect(fonte.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL|RESTRICT)/g, "").replace(/ADD COLUMN IF NOT EXISTS/g, "")).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|ADD COLUMN)\b/i);
    expect(fonte).toMatch(/^BEGIN;/m);
    expect(fonte).toMatch(/^COMMIT;/m);
  });
});
