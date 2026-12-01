/**
 * LANÇAMENTOS DO MÊS — o SQL de produção (prisma/sql/2027-03-26_folha_lancamentos.sql) rodado de verdade num PostgreSQL
 * descartável, POR CIMA do banco como está (o custo de pessoal já em uso, com colaborador, foto do mês e dados):
 *  - cria UMA tabela (folha_lancamentos) — e mais nada: nenhuma tabela existente muda coluna, linha, índice ou chave;
 *  - é idempotente (roda três vezes, com lançamento gravado, sem erro e sem mudar nada);
 *  - apagar o usuário que lançou NÃO apaga o lançamento (o nome fica); apagar o colaborador ou a empresa leva os dele;
 *  - dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`).
 * E a consulta só de leitura dos contratos com a recorrência antiga (docs/sql/contratos-com-recorrencia-antiga.sql) roda
 * sobre o schema do Prisma, sem erro e sem mudar nada.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-folha-lancamentos
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 60_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-26_folha_lancamentos.sql");
const CONSULTA = path.join(RAIZ, "docs/sql/contratos-com-recorrencia-antiga.sql");
const SCHEMA = `teste_sql_folha_lanc_${process.pid}`;
const PRISMA = `teste_sql_folha_lanc_prisma_${process.pid}`;
const T = "folha_lancamentos";

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

/** O banco hoje: o que o arquivo referencia, já em uso (o custo de pessoal tem colaborador e foto do mês) */
const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "tecnicos" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas"("id") ON DELETE CASCADE, "nome" TEXT NOT NULL);
  CREATE TABLE "folha_snapshots" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "competencia" TEXT NOT NULL, "colaborador_id" TEXT NOT NULL, "custo_total" DECIMAL(12,2) NOT NULL);
  INSERT INTO "empresas" VALUES ('e1', 'Clima Total'), ('e2', 'Outra');
  INSERT INTO "usuarios" VALUES ('u1', 'Ana'), ('u2', 'Beto');
  INSERT INTO "tecnicos" VALUES ('t1', 'e1', 'João'), ('t2', 'e1', 'Maria'), ('t3', 'e2', 'Zé');
  INSERT INTO "folha_snapshots" VALUES ('f1', 'e1', '2026-11', 't1', 4321.09);
`;
const colunas = (schema: string, tabela: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(datetime_precision::text, '-') || ' ' || coalesce(numeric_precision::text, '-') || ',' || coalesce(numeric_scale::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, tabela: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${tabela}' ORDER BY indexname`);
const chaves = (schema: string, tabela: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${tabela}'::regclass ORDER BY conname`);
const tabelas = () => sql(`SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`).split(",");
const linhas = (tabela: string) => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM "${tabela}" t`);
const retrato = (lista: string[]) => lista.map((t) => `${t}\n${colunas(SCHEMA, t)}\n${indices(SCHEMA, t)}\n${chaves(SCHEMA, t)}\n${linhas(t)}`).join("\n=====\n");
const lancar = (id: string, empresa: string, colaborador: string, criadoPor: string | null) =>
  sql(`INSERT INTO "${T}" ("id", "empresa_id", "colaborador_id", "competencia", "tipo", "data", "horas", "valor_hora", "valor", "criado_por_id", "criado_por_nome")
    VALUES ('${id}', '${empresa}', '${colaborador}', '2026-12', 'HORA_EXTRA', '2026-12-05', 10, 21.83, 218.30, ${criadoPor ? `'${criadoPor}'` : "NULL"}, 'Ana')`);

describe.skipIf(!URL)("SQL de produção: lançamentos do mês do custo de pessoal (PostgreSQL real)", () => {
  let antes = { tabelas: [] as string[], existentes: "" };

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    antes = { tabelas: tabelas(), existentes: retrato(tabelas()) };
    psql(["-f", ARQUIVO]);
  }, 120_000);

  afterAll(() => {
    if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("cria UMA tabela — e mais nada: nenhuma tabela existente ganha, perde ou muda coluna, linha, índice ou chave", () => {
    expect(tabelas()).toEqual([...antes.tabelas, T].sort());
    expect(retrato(antes.tabelas)).toBe(antes.existentes);
    expect(sql(`SELECT count(*) FROM "${T}"`)).toBe("0");
    expect(sql(`SELECT count(*) FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = '${SCHEMA}' AND t.typtype = 'e'`)).toBe("0");
  });

  it("guarda centavos (12,2) e horas com duas casas; quem lançou é obrigatório pelo nome; excluir é marcar", () => {
    lancar("l1", "e1", "t1", "u1");
    sql(`UPDATE "${T}" SET "valor" = 1234567.899, "horas" = 7.555 WHERE "id" = 'l1'`);
    expect(sql(`SELECT "valor" || '|' || "horas" || '|' || coalesce("excluido_em"::text, '-') FROM "${T}" WHERE "id" = 'l1'`)).toBe("1234567.90|7.56|-");
    expect(() => sql(`INSERT INTO "${T}" ("id", "empresa_id", "colaborador_id", "competencia", "tipo", "data", "valor") VALUES ('lx', 'e1', 't1', '2026-12', 'BONUS', '2026-12-01', 10)`)).toThrow(/criado_por_nome/);
    expect(() => lancar("ly", "e1", "nao-existe", null)).toThrow(/folha_lancamentos_colaborador_id_fkey/);
  });

  it("é IDEMPOTENTE: rodar de novo (três vezes), com lançamento gravado, não dá erro e não muda nada", () => {
    const depois = retrato(tabelas());
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect(retrato(tabelas())).toBe(depois);
  });

  it("apagar o usuário NÃO apaga o lançamento (só esvazia a ligação; o nome fica); apagar o colaborador ou a empresa leva os dele — e só os dele", () => {
    lancar("l2", "e1", "t2", "u2"); lancar("l3", "e2", "t3", "u2");
    sql(`DELETE FROM "usuarios" WHERE "id" = 'u2'`);
    expect(sql(`SELECT string_agg("id" || ':' || coalesce("criado_por_id", '-') || ':' || "criado_por_nome", ',' ORDER BY "id") FROM "${T}"`)).toBe("l1:u1:Ana,l2:-:Ana,l3:-:Ana");
    sql(`DELETE FROM "tecnicos" WHERE "id" = 't2'`);
    expect(sql(`SELECT string_agg("id", ',' ORDER BY "id") FROM "${T}"`)).toBe("l1,l3");
    sql(`DELETE FROM "empresas" WHERE "id" = 'e2'`);
    expect(sql(`SELECT string_agg("id", ',' ORDER BY "id") FROM "${T}"`)).toBe("l1");
  });

  it("o arquivo só ACRESCENTA: uma tabela e dois índices, cada um com a sua guarda — sem apagar, alterar, preencher ou criar enum", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(fonte).not.toMatch(/CREATE TYPE|ALTER TYPE|DROP |TRUNCATE|DELETE FROM|UPDATE "|ALTER COLUMN|RENAME|INSERT |ADD COLUMN|ALTER TABLE/);
    expect(fonte.match(/CREATE TABLE IF NOT EXISTS "folha_lancamentos"/g)).toHaveLength(1);
    expect(fonte.match(/CREATE TABLE/g)).toHaveLength(1);
    expect(fonte.match(/CREATE INDEX IF NOT EXISTS/g)).toHaveLength(2);
    expect(fonte.match(/CREATE (UNIQUE )?INDEX/g)).toHaveLength(2);
    expect(fonte).toMatch(/^BEGIN;[\s\S]*COMMIT;\s*$/m);
  });

  it("dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`); a consulta da recorrência antiga roda nele, só lendo", () => {
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    expect(colunas(SCHEMA, T)).toBe(colunas(PRISMA, T));
    expect(indices(SCHEMA, T)).toBe(indices(PRISMA, T));
    expect(chaves(SCHEMA, T)).toBe(chaves(PRISMA, T));

    // A consulta dos contratos com a recorrência antiga: só SELECT, roda sem erro e acha o contrato ligado
    const consulta = fs.readFileSync(CONSULTA, "utf8");
    expect(consulta.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n")).not.toMatch(/\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE|TRUNCATE)\b/i);
    sql(`INSERT INTO "empresas" ("id", "nome", "cnpj", "email", "atualizado_em") VALUES ('e1', 'Clima Total', '1', 'e@x.com', now());
      INSERT INTO "clientes" ("id", "empresa_id", "nome", "cpf_cnpj", "atualizado_em") VALUES ('c1', 'e1', 'Hospital', '11', now());
      INSERT INTO "contratos" ("id", "empresa_id", "cliente_id", "numero", "tipo", "data_inicio", "recorrencia", "frequencia_recorrencia", "atualizado_em")
        VALUES ('ct1', 'e1', 'c1', 'CT-1', 'MANUTENCAO_PREVENTIVA', now(), true, 'MENSAL', now()), ('ct2', 'e1', 'c1', 'CT-2', 'MANUTENCAO_PREVENTIVA', now(), false, NULL, now());`, PRISMA);
    const r = psql(["-f", CONSULTA], PRISMA);
    expect(r.split("\n")).toHaveLength(1);
    expect(r).toMatch(/^Clima Total\|CT-1\|ATIVO\|Hospital\|t\|MENSAL\|0\|0\|\|0$/);
  });
});
