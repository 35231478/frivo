/**
 * O SQL de produção (prisma/sql/2027-05-16_nova_receita.sql) rodado de verdade num PostgreSQL descartável,
 * POR CIMA de um banco com contas a receber já em uso:
 *  - acrescenta TRÊS colunas opcionais e UM índice em "contas_receber", e mais nada;
 *  - as contas que já existem continuam iguais, linha por linha, com as colunas novas vazias;
 *  - é idempotente (roda três vezes, com dados gravados, sem erro e sem mudar nada);
 *  - dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-nova-receita
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-05-16_nova_receita.sql");
const SCHEMA = `teste_nr_sql_${process.pid}`;
const PRISMA = `teste_nr_prisma_${process.pid}`;
const T = "contas_receber";
const NOVAS = /^(data_competencia|codigo_referencia|nsu) /;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

/** Produção hoje, reduzida ao que o arquivo toca: contas a receber já em uso */
const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "clientes" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "nome" TEXT NOT NULL);
  CREATE TABLE "contas_receber" (
    "id" TEXT PRIMARY KEY,
    "empresa_id" TEXT NOT NULL,
    "cliente_id" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "valor" DECIMAL(12,2) NOT NULL,
    "data_vencimento" TIMESTAMP(3),
    "observacao" TEXT,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE INDEX "contas_receber_cliente_id_idx" ON "contas_receber" ("cliente_id");
  INSERT INTO "empresas" VALUES ('e1', 'Clima Total');
  INSERT INTO "clientes" VALUES ('c1', 'e1', 'Academia Movimento');
  INSERT INTO "contas_receber" ("id", "empresa_id", "cliente_id", "numero", "descricao", "valor", "data_vencimento")
    VALUES ('cr1', 'e1', 'c1', 'CR-1', 'Serviço avulso', 1850.00, '2026-12-15'),
           ('cr2', 'e1', 'c1', 'CR-2', 'Manutenção — parcela 1/3', 616.68, NULL);
`;

const colunas = (schema: string, tabela: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(character_maximum_length::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ORDER BY column_name`);
const indices = (schema: string, tabela: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${tabela}' ORDER BY indexname`);
const tabelas = () => sql(`SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`);
const linhas = (tabela: string) => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM "${tabela}" t`);
const retrato = () => ["empresas", "clientes", T].map((t) => `${t}\n${colunas(SCHEMA, t)}\n${indices(SCHEMA, t)}\n${linhas(t)}`).join("\n=====\n");

describe.skipIf(!URL)("SQL de produção: Nova receita (PostgreSQL real)", () => {
  let antes = { tabelas: "", outras: "", colunas: [] as string[], indices: [] as string[], contas: "" };

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    antes = {
      tabelas: tabelas(),
      outras: ["empresas", "clientes"].map((t) => `${colunas(SCHEMA, t)}\n${indices(SCHEMA, t)}\n${linhas(t)}`).join("\n"),
      colunas: colunas(SCHEMA, T).split("\n"),
      indices: indices(SCHEMA, T).split("\n"),
      contas: sql(`SELECT string_agg("id" || '|' || "descricao" || '|' || "valor" || '|' || coalesce("data_vencimento"::text, '-'), ',' ORDER BY "id") FROM "${T}"`),
    };
    psql(["-f", ARQUIVO]);
  }, 120_000);

  afterAll(() => {
    if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("acrescenta só as três colunas e o índice; nenhuma tabela nova, nenhuma outra muda", () => {
    expect(tabelas()).toBe(antes.tabelas);
    expect(["empresas", "clientes"].map((t) => `${colunas(SCHEMA, t)}\n${indices(SCHEMA, t)}\n${linhas(t)}`).join("\n")).toBe(antes.outras);
    const agora = colunas(SCHEMA, T).split("\n");
    expect(agora.filter((c) => !antes.colunas.includes(c))).toEqual([
      "codigo_referencia character varying varchar YES - 60",
      "data_competencia date date YES - -",
      "nsu character varying varchar YES - 40",
    ]);
    expect(antes.colunas.every((c) => agora.includes(c))).toBe(true);
    const novos = indices(SCHEMA, T).split("\n").filter((i) => !antes.indices.includes(i));
    expect(novos).toEqual(['CREATE INDEX contas_receber_empresa_id_data_competencia_idx ON contas_receber USING btree (empresa_id, data_competencia)']);
  });

  it("as contas que já existiam continuam iguais, com as colunas novas vazias", () => {
    expect(sql(`SELECT string_agg("id" || '|' || "descricao" || '|' || "valor" || '|' || coalesce("data_vencimento"::text, '-'), ',' ORDER BY "id") FROM "${T}"`)).toBe(antes.contas);
    expect(sql(`SELECT count(*) FROM "${T}" WHERE "data_competencia" IS NOT NULL OR "codigo_referencia" IS NOT NULL OR "nsu" IS NOT NULL`)).toBe("0");
  });

  it("guarda o dia civil, e recusa código e NSU maiores que o limite", () => {
    sql(`UPDATE "${T}" SET "data_competencia" = '2026-12-09', "codigo_referencia" = 'PC-4471', "nsu" = '123456' WHERE "id" = 'cr1'`);
    expect(sql(`SELECT "data_competencia" || '|' || "codigo_referencia" || '|' || "nsu" FROM "${T}" WHERE "id" = 'cr1'`)).toBe("2026-12-09|PC-4471|123456");
    expect(() => sql(`UPDATE "${T}" SET "codigo_referencia" = repeat('x', 61) WHERE "id" = 'cr1'`)).toThrow(/too long/);
    expect(() => sql(`UPDATE "${T}" SET "nsu" = repeat('9', 41) WHERE "id" = 'cr1'`)).toThrow(/too long/);
  });

  it("é idempotente: roda de novo, com dados gravados, sem erro e sem mudar nada", () => {
    const antesDeRodar = retrato();
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]);
    expect(retrato()).toBe(antesDeRodar);
  });

  it("dá exatamente o que o Prisma espera (comparado com `prisma db push`)", () => {
    execFileSync("psql", [URL!, "-q", "-c", `CREATE SCHEMA ${PRISMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}` }, stdio: "pipe",
    });
    const minhas = colunas(SCHEMA, T).split("\n").filter((l) => NOVAS.test(l));
    const doPrisma = colunas(PRISMA, T).split("\n").filter((l) => NOVAS.test(l));
    expect(minhas).toHaveLength(3);
    expect(minhas).toEqual(doPrisma);
    const idx = (s: string) => indices(s, T).replaceAll(`${s}.`, "").split("\n").filter((i) => /data_competencia/.test(i));
    expect(idx(SCHEMA)).toEqual(idx(PRISMA));
  });
});
