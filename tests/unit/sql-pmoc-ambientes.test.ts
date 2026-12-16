/**
 * PMOC — AMBIENTES CLIMATIZADOS: o SQL de produção (prisma/sql/2027-06-08_pmoc_ambientes.sql) rodado de verdade
 * num PostgreSQL descartável, POR CIMA de um banco que já tem planos:
 *  - cria UMA tabela ("pmoc_ambientes") e mais nada — nenhuma tabela que já existe ganha coluna;
 *  - é idempotente (roda três vezes), inclusive com ambientes já gravados;
 *  - setor vazio é '' e a chave (plano, setor, nome) não deixa repetir; apagar o plano apaga os ambientes dele;
 *  - o resultado é EXATAMENTE o que o Prisma espera (comparado com `prisma db push`).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-pmoc-ambientes
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-08_pmoc_ambientes.sql");
const SCHEMA = `teste_ambientes_sql_${process.pid}`;
const PRISMA = `teste_ambientes_sql_prisma_${process.pid}`;
const T = "pmoc_ambientes";

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

const BASE = `
  CREATE TABLE "pmocs" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  INSERT INTO "pmocs" VALUES ('p1', 'PMOC 2027'), ('p2', 'PMOC da filial');
`;
const colunas = (schema: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' '
  || coalesce(numeric_precision::text, '-') || ' ' || coalesce(numeric_scale::text, '-') || ' ' || coalesce(datetime_precision::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${T}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${T}' ORDER BY indexname`);
const chaves = (schema: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${T}'::regclass ORDER BY conname`);
const tabelas = () => sql(`SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`);
const ambiente = (id: string, extra: Record<string, string> = {}) => {
  const campos = { id, empresa_id: "e1", pmoc_id: "p1", nome: "Recepção", atualizado_em: "2027-06-08 15:00", ...extra };
  return sql(`INSERT INTO "${T}" (${Object.keys(campos).map((c) => `"${c}"`).join(", ")}) VALUES (${Object.values(campos).map((v) => `'${v}'`).join(", ")})
    RETURNING '[' || "setor" || ']|' || "area_estimada" || '|' || ("criado_em" IS NOT NULL)`);
};

describe.skipIf(!URL)("SQL de produção: PMOC — ambientes climatizados (PostgreSQL real)", () => {
  let antes = "";

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    antes = sql(`SELECT string_agg("id" || '|' || "nome", ';' ORDER BY "id") FROM "pmocs"`);
    psql(["-f", ARQUIVO]);
  }, 120_000);

  afterAll(() => {
    if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("cria UMA tabela e mais nada: os planos ficam como estavam", () => {
    expect(tabelas()).toBe([T, "pmocs"].join(","));
    expect(sql(`SELECT string_agg(column_name, ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'pmocs'`)).toBe("id,nome");
    expect(sql(`SELECT string_agg("id" || '|' || "nome", ';' ORDER BY "id") FROM "pmocs"`)).toBe(antes);
    expect(sql(`SELECT string_agg(column_name, ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = '${T}'`)).toBe([
      "id", "empresa_id", "pmoc_id", "nome", "setor", "area_m2", "area_estimada", "ocupantes_fixos", "ocupantes_flutuantes", "atividade", "carga_termica_btuh",
      "criado_em", "atualizado_em",
    ].join(","));
  });

  it("o ambiente nasce sem setor ('') e com a área não estimada; nome, plano e empresa são obrigatórios", () => {
    expect(ambiente("a1")).toBe("[]|false|true");
    for (const campo of ["nome", "pmoc_id", "empresa_id", "setor"])
      expect(() => sql(`INSERT INTO "${T}" ("id", "empresa_id", "pmoc_id", "nome", "atualizado_em") VALUES ('x', 'e1', 'p1', 'Sala', now()); UPDATE "${T}" SET "${campo}" = NULL WHERE "id" = 'x'`), campo).toThrow(/null value in column/);
    expect(sql(`SELECT count(*) FROM "${T}" WHERE "id" = 'x'`)).toBe("0");
  });

  it("a chave (plano, setor, nome): o mesmo ambiente não entra duas vezes, nem sem setor; noutro setor ou plano, sim", () => {
    expect(() => ambiente("a1-repetido")).toThrow(/pmoc_ambientes_pmoc_id_setor_nome_key/);
    expect(ambiente("a2", { setor: "Bloco A" })).toBe("[Bloco A]|false|true");
    expect(() => ambiente("a2-repetido", { setor: "Bloco A" })).toThrow(/pmoc_ambientes_pmoc_id_setor_nome_key/);
    ambiente("a3", { pmoc_id: "p2" });
    expect(() => ambiente("ruim", { pmoc_id: "nao-existe", nome: "Outra" })).toThrow(/pmoc_ambientes_pmoc_id_fkey/);
  });

  it("é IDEMPOTENTE: rodar de novo (três vezes) não dá erro e não muda nada — nem com ambientes gravados", () => {
    ambiente("a4", { nome: "Auditório", area_m2: "120.50", area_estimada: "true", ocupantes_fixos: "2", ocupantes_flutuantes: "80", carga_termica_btuh: "60000" });
    const retrato = () => [tabelas(), colunas(SCHEMA), indices(SCHEMA), chaves(SCHEMA),
      sql(`SELECT string_agg(concat_ws('|', "id", "setor", "nome", coalesce("area_m2"::text, '-'), "area_estimada", coalesce("ocupantes_flutuantes"::text, '-')), ';' ORDER BY "id") FROM "${T}"`)].join("\n---\n");
    const antesDeRepetir = retrato();
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect(retrato()).toBe(antesDeRepetir);
    expect(retrato()).toContain("a4||Auditório|120.50|t|80");
  });

  it("apagar o PLANO apaga os ambientes dele (os do outro plano ficam)", () => {
    sql(`DELETE FROM "pmocs" WHERE "id" = 'p1'`);
    expect(sql(`SELECT string_agg("id", ',') FROM "${T}"`)).toBe("a3");
  });

  it("não cria enum, não apaga nem altera nada, e cada criação tem a sua guarda de idempotência", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(fonte).not.toMatch(/CREATE TYPE|ALTER TYPE|DROP |TRUNCATE|(?<!ON )DELETE |(?<!ON )UPDATE |ALTER COLUMN|ADD COLUMN|RENAME|INSERT /);
    expect(fonte.match(/^\s*CREATE (UNIQUE )?(TABLE|INDEX)/gm)).toHaveLength(3); // a tabela e 2 índices
    expect(fonte.match(/ADD CONSTRAINT/g)).toHaveLength(1);
    expect(fonte.match(/IF NOT EXISTS/g)).toHaveLength(3 + 1);
    expect([...new Set([...fonte.matchAll(/ALTER TABLE "([^"]+)"/g)].map((m) => m[1]))]).toEqual([T]);
    expect(fonte).toMatch(/^BEGIN;[\s\S]*COMMIT;\s*$/m);
  });

  it("o resultado é EXATAMENTE o que o Prisma espera: colunas, índices e chaves da tabela nova", () => {
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    expect(colunas(SCHEMA)).toBe(colunas(PRISMA));
    expect(indices(SCHEMA)).toBe(indices(PRISMA));
    expect(chaves(SCHEMA)).toBe(chaves(PRISMA));
    expect(chaves(SCHEMA)).toContain("pmoc_ambientes_pmoc_id_fkey FOREIGN KEY (pmoc_id) REFERENCES pmocs(id) ON UPDATE CASCADE ON DELETE CASCADE");
  }, 180_000);
});
