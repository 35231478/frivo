/**
 * Projetos / obras (O-1, PR B): o SQL de produção (prisma/sql/2027-03-13_projetos_o1_os.sql) rodado de verdade num
 * PostgreSQL descartável, por cima do SQL do PR A (a ordem de produção): cria UMA tabela ("projeto_os"), é idempotente,
 * não mexe em "ordens_servico" e o resultado é EXATAMENTE o que o Prisma espera. A chave única (etapa, chave) impede gerar
 * a mesma OS duas vezes; uma OS fica em uma obra só; apagar a OS deixa a linha (sem OS).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-projetos-o1-os
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const PR_A = path.join(RAIZ, "prisma/sql/2027-03-12_projetos_o1.sql");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-13_projetos_o1_os.sql");
const POSTERIORES = ["2027-03-14_projetos_o2_planilhas.sql", "2027-03-16_projetos_o4_recebimento.sql", "2027-03-17_projetos_o4_medicoes.sql", "2027-03-18_projetos_o4_medicoes_contas.sql", "2027-03-19_projetos_o3_materiais.sql", "2027-03-20_projetos_o3_custo_real.sql", "2027-03-22_projetos_o5_diario_relatorio.sql", "2027-03-23_projetos_o5_portal.sql", "2027-03-24_projetos_o5_entrega.sql", "2027-03-25_projetos_o6_aditivos.sql"].map((f) => path.join(RAIZ, "prisma/sql", f));
const SCHEMA = `teste_projetos_os_sql_${process.pid}`;
const PRISMA = `teste_projetos_os_sql_prisma_${process.pid}`;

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
  CREATE TABLE "produtos" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "cargos" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "contas_receber" ("id" TEXT PRIMARY KEY);
  CREATE TABLE "ordens_servico" ("id" TEXT PRIMARY KEY, "numero" TEXT NOT NULL);
  INSERT INTO "empresas" VALUES ('e1', 'Ventura (fictícia)');
  INSERT INTO "clientes" VALUES ('c1', 'Condomínio Aurora (fictício)');
  INSERT INTO "ordens_servico" VALUES ('os1', 'OS-1'), ('os2', 'OS-2');
`;
const colunas = (schema: string, t: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ' ' || coalesce(numeric_scale::text, '-') || ' ' || coalesce(datetime_precision::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, t: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' ORDER BY indexname`);
const chaves = (schema: string, t: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass ORDER BY conname`);
const linha = (id: string, os: string | null, etapa: string | null, chave: string | null) => `INSERT INTO "projeto_os" ("id", "empresa_id", "projeto_id", "etapa_id", "ordem_servico_id", "chave", "atualizado_em")
  VALUES ('${id}', 'e1', 'p1', ${etapa ? `'${etapa}'` : "NULL"}, ${os ? `'${os}'` : "NULL"}, ${chave ? `'${chave}'` : "NULL"}, now())`;

describe.skipIf(!URL)("SQL de produção: Projetos O-1, PR B — projeto_os (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    psql(["-f", PR_A]);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª vez: idempotente
    // Os SQLs seguintes, na ordem de produção (a O-2 pôs "valor" em projeto_etapas): o Prisma de hoje é o de depois deles
    for (const f of POSTERIORES) psql(["-f", f]);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    sql(`INSERT INTO "projetos" ("id", "empresa_id", "numero", "titulo", "cliente_id", "atualizado_em") VALUES ('p1', 'e1', 'OBR-1', 'Sede', 'c1', now());
      INSERT INTO "projeto_etapas" ("id", "empresa_id", "projeto_id", "ordem", "nome", "atualizado_em") VALUES ('et1', 'e1', 'p1', 1, 'Instalação', now())`);
  }, 180_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("a tabela é IDÊNTICA à que o Prisma espera; as do PR A também continuam iguais", () => {
    for (const t of ["projeto_os", "projetos", "projeto_etapas"]) {
      expect(colunas(SCHEMA, t), t).toBe(colunas(PRISMA, t));
      expect(indices(SCHEMA, t), t).toBe(indices(PRISMA, t));
      expect(chaves(SCHEMA, t), t).toBe(chaves(PRISMA, t));
    }
    expect(sql(`SELECT string_agg(column_name, ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'ordens_servico'`)).toBe("id,numero");
  });

  it("a mesma chave da etapa não entra duas vezes; uma OS em uma obra só; a ligada à mão (sem chave) não conflita", () => {
    sql(linha("x1", "os1", "et1", "D:2026-12-01"));
    expect(() => sql(linha("x2", "os2", "et1", "D:2026-12-01"))).toThrow(/projeto_os_etapa_id_chave_key/);
    expect(() => sql(linha("x3", "os1", "et1", "D:2026-12-02"))).toThrow(/projeto_os_ordem_servico_id_key/);
    sql(linha("x4", "os2", "et1", null));
    expect(sql(`SELECT "origem" || '|' || coalesce("quantidade_executada"::text, 'null') FROM "projeto_os" WHERE "id" = 'x4'`)).toBe("GERADA|null");
  });

  it("apagar a OS deixa a linha (a geração não recria); apagar a etapa só esvazia; apagar a obra leva tudo", () => {
    sql(`DELETE FROM "ordens_servico" WHERE "id" = 'os1'`);
    expect(sql(`SELECT coalesce("ordem_servico_id", 'null') || '|' || "chave" FROM "projeto_os" WHERE "id" = 'x1'`)).toBe("null|D:2026-12-01");
    sql(`DELETE FROM "projeto_etapas" WHERE "id" = 'et1'`);
    expect(sql(`SELECT count(*) FROM "projeto_os" WHERE "etapa_id" IS NULL`)).toBe("2");
    sql(`DELETE FROM "projetos" WHERE "id" = 'p1'`);
    expect(sql(`SELECT count(*) FROM "projeto_os"`)).toBe("0");
    expect(sql(`SELECT count(*) FROM "ordens_servico"`)).toBe("1");
  });

  it("é só aditivo: uma tabela nova numa transação; sem enum, sem coluna em tabela existente", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect([...fonte.matchAll(/CREATE TABLE IF NOT EXISTS "([a-z_]+)"/g)].map((m) => m[1])).toEqual(["projeto_os"]);
    expect(fonte.match(/CREATE (?:UNIQUE )?INDEX/g)?.length).toBe(fonte.match(/CREATE (?:UNIQUE )?INDEX IF NOT EXISTS/g)?.length);
    expect(fonte.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL|RESTRICT)/g, "")).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|ADD COLUMN)\b/i);
    expect(fonte).toMatch(/^BEGIN;/m);
    expect(fonte).toMatch(/^COMMIT;/m);
  });
});
