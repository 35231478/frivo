/**
 * F11 (docs/fluxo-extrato/proposta.md, Parte 7): o SQL de produção das automações da conciliação
 * (prisma/sql/2027-05-22_conciliacao_automacoes.sql) rodado de verdade num PostgreSQL descartável, depois dos do F10:
 * a tabela fica IDÊNTICA à que o Prisma espera (colunas, índices, chaves), idempotente (3×), e o CHECK do tipo.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-conciliacao-automacoes
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-05-22_conciliacao_automacoes.sql");
/** Lote 2: nome, ordem, condições e conciliar (e as colunas da conciliação automática nas outras tabelas) */
const AUTOMATICA = path.join(RAIZ, "prisma/sql/2027-07-06_conciliacao_automatica.sql");
/** Lote 5: escopo (extrato ou documento), junto das colunas novas de Importações */
const IMPORTACOES = path.join(RAIZ, "prisma/sql/2027-07-08_importacoes_lancamentos.sql");
const SCHEMA = `teste_conc_aut_sql_${process.pid}`;
const PRISMA = `teste_conc_aut_sql_prisma_${process.pid}`;
const TABELA = "conciliacao_automacoes";

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const push = (schema: string) => {
  const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
  execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
};
const colunas = (schema: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${TABELA}' ORDER BY column_name`);
const indices = (schema: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${TABELA}' ORDER BY indexname`);
const restricoes = (schema: string, tipo: "c" | "outras") => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND c.conrelid = '${schema}.${TABELA}'::regclass
  AND contype ${tipo === "c" ? "=" : "<>"} 'c' ORDER BY conname`);

describe.skipIf(!URL)("SQL de produção: automações da conciliação (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    push(PRISMA);
    // O banco de antes: o schema inteiro do Prisma sem a tabela nova (só aqui, num banco descartável)
    push(SCHEMA);
    sql(`DROP TABLE "${TABELA}" CASCADE`);
    for (let i = 0; i < 3; i++) for (const f of [ARQUIVO, AUTOMATICA, IMPORTACOES]) psql(["-f", f]); // 3×: idempotente
    sql(`INSERT INTO "empresas" ("id", "nome", "cnpj", "email", "atualizado_em") VALUES ('e1', 'E', '1', 'e@x', now())`);
  }, 240_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("a tabela fica IDÊNTICA à que o Prisma espera: colunas, tipos, índices e chaves", () => {
    expect(colunas(SCHEMA)).toBe(colunas(PRISMA));
    expect(indices(SCHEMA)).toBe(indices(PRISMA));
    expect(restricoes(SCHEMA, "outras")).toBe(restricoes(PRISMA, "outras"));
    expect(restricoes(SCHEMA, "outras")).toMatch(/conciliacao_automacoes_empresa_id_fkey FOREIGN KEY \(empresa_id\) REFERENCES empresas\(id\) ON UPDATE CASCADE ON DELETE CASCADE/);
    expect(restricoes(SCHEMA, "outras")).toMatch(/conciliacao_automacoes_categoria_id_fkey .* ON DELETE SET NULL/);
  });

  it("a mais, uma vez só mesmo rodando 3×: os CHECK do escopo e do tipo", () => {
    expect(restricoes(SCHEMA, "c").split("\n").map((l) => l.split(" ")[0])).toEqual(["conciliacao_automacoes_escopo_check", "conciliacao_automacoes_tipo_check"]);
    sql(`INSERT INTO "${TABELA}" ("id", "empresa_id", "tipo", "texto", "atualizado_em") VALUES ('a1', 'e1', 'DESPESA', 'POSTO', now())`);
    expect(() => sql(`INSERT INTO "${TABELA}" ("id", "empresa_id", "tipo", "texto", "atualizado_em") VALUES ('a2', 'e1', 'OUTRO', 'X', now())`)).toThrow(/conciliacao_automacoes_tipo_check/);
  });

  it("a regra que já existia continua como era: sem nome, sem condições, sem conciliar sozinha", () => {
    expect(sql(`SELECT coalesce("nome", '-') || ' ' || "ordem" || ' ' || coalesce("condicoes"::text, '-') || ' ' || "conciliar" FROM "${TABELA}" WHERE "id" = 'a1'`)).toBe("- 0 - false");
  });

  it.each([ARQUIVO, AUTOMATICA, IMPORTACOES])("o SQL é só aditivo: nenhum UPDATE, DELETE, DROP nem INSERT (%s)", (arquivo) => {
    const corpo = readFileSync(arquivo, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").replace(/ON (DELETE|UPDATE) (RESTRICT|CASCADE|SET NULL)/g, "");
    expect(corpo).not.toMatch(/\b(UPDATE|DELETE|DROP|INSERT|TRUNCATE)\b/);
  });
});
