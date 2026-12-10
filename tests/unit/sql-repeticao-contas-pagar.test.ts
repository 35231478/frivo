/**
 * O SQL de produção (prisma/sql/2027-05-22_repeticao_contas_pagar.sql) rodado de verdade num PostgreSQL descartável,
 * POR CIMA de um banco com despesas recorrentes já em uso:
 *  - acrescenta DUAS colunas na regra, UMA na conta e UM índice único, e mais nada;
 *  - as regras e as contas que já existem continuam iguais, com as colunas novas vazias;
 *  - o único recusa o mesmo número duas vezes na mesma regra; nulos (as contas de antes) não conflitam;
 *  - é idempotente (roda três vezes, com dados gravados, sem erro e sem mudar nada);
 *  - dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-repeticao-contas-pagar
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-05-22_repeticao_contas_pagar.sql");
const SCHEMA = `teste_rep_sql_${process.pid}`;
const PRISMA = `teste_rep_prisma_${process.pid}`;
const T = "contas_pagar";
const R = "contas_pagar_recorrencias";
const NOVAS: Record<string, RegExp> = { contas_pagar_recorrencias: /^(rateio|codigo_referencia|frequencia|passo|primeiro_vencimento) /, contas_pagar: /^recorrencia_numero / };

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

/** Produção hoje, reduzida ao que o arquivo toca: regras de repetição e as contas delas */
const BASE = `
  CREATE TABLE "contas_pagar_recorrencias" (
    "id" TEXT PRIMARY KEY,
    "empresa_id" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "ocorrencias" INTEGER,
    "situacao" TEXT NOT NULL DEFAULT 'ATIVA'
  );
  CREATE TABLE "contas_pagar" (
    "id" TEXT PRIMARY KEY,
    "empresa_id" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "recorrencia_id" TEXT,
    "ref_ano" INTEGER,
    "ref_mes" INTEGER
  );
  CREATE UNIQUE INDEX "contas_pagar_recorrencia_id_ref_ano_ref_mes_key" ON "contas_pagar" ("recorrencia_id", "ref_ano", "ref_mes");
  INSERT INTO "contas_pagar_recorrencias" VALUES ('r1', 'e1', 'Aluguel do galpão', NULL, 'ATIVA'), ('r2', 'e1', 'Seguro', 12, 'ATIVA');
  INSERT INTO "contas_pagar" VALUES ('cp1', 'e1', 'CP-1', 'Aluguel do galpão — dez/2026', 'r1', 2026, 12),
                                    ('cp2', 'e1', 'CP-2', 'Aluguel do galpão — jan/2027', 'r1', 2027, 1),
                                    ('cp3', 'e1', 'CP-3', 'Compra avulsa', NULL, NULL, NULL);
`;

const colunas = (schema: string, tabela: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(character_maximum_length::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ORDER BY column_name`);
const indices = (schema: string, tabela: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${tabela}' ORDER BY indexname`);
const tabelas = () => sql(`SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`);
const linhas = (tabela: string) => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM "${tabela}" t`);
const retrato = () => [R, T].map((t) => `${t}\n${colunas(SCHEMA, t)}\n${indices(SCHEMA, t)}\n${linhas(t)}`).join("\n=====\n");

describe.skipIf(!URL)("SQL de produção: repetição do contas a pagar, P4 (PostgreSQL real)", () => {
  let antes = { tabelas: "", colunas: {} as Record<string, string[]>, indices: {} as Record<string, string[]>, dados: "" };
  const dados = () => `${sql(`SELECT string_agg("id" || '|' || "descricao" || '|' || coalesce("ocorrencias"::text, '-'), ',' ORDER BY "id") FROM "${R}"`)}
${sql(`SELECT string_agg("id" || '|' || "descricao" || '|' || coalesce("recorrencia_id", '-'), ',' ORDER BY "id") FROM "${T}"`)}`;

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    antes = {
      tabelas: tabelas(),
      colunas: { [R]: colunas(SCHEMA, R).split("\n"), [T]: colunas(SCHEMA, T).split("\n") },
      indices: { [R]: indices(SCHEMA, R).split("\n"), [T]: indices(SCHEMA, T).split("\n") },
      dados: dados(),
    };
    psql(["-f", ARQUIVO]);
  }, 120_000);

  afterAll(() => {
    if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("acrescenta só as seis colunas e o índice único; nenhuma tabela nova, nenhuma outra coluna muda", () => {
    expect(tabelas()).toBe(antes.tabelas);
    const novas = (t: string) => colunas(SCHEMA, t).split("\n").filter((c) => !antes.colunas[t].includes(c));
    expect(novas(R)).toEqual([
      "codigo_referencia character varying varchar YES - 60",
      "frequencia text text YES - -",
      "passo integer int4 YES - -",
      "primeiro_vencimento date date YES - -",
      "rateio jsonb jsonb YES - -",
    ]);
    expect(novas(T)).toEqual(["recorrencia_numero integer int4 YES - -"]);
    for (const t of [R, T]) expect(antes.colunas[t].every((c) => colunas(SCHEMA, t).split("\n").includes(c))).toBe(true);
    expect(indices(SCHEMA, R).split("\n")).toEqual(antes.indices[R]);
    expect(indices(SCHEMA, T).split("\n").filter((i) => !antes.indices[T].includes(i))).toEqual([
      "CREATE UNIQUE INDEX contas_pagar_recorrencia_id_recorrencia_numero_key ON contas_pagar USING btree (recorrencia_id, recorrencia_numero)",
    ]);
  });

  it("as regras e as contas que já existiam continuam iguais, com as colunas novas vazias", () => {
    expect(dados()).toBe(antes.dados);
    expect(sql(`SELECT count(*) FROM "${T}" WHERE "recorrencia_numero" IS NOT NULL`)).toBe("0");
    expect(sql(`SELECT count(*) FROM "${R}" WHERE "rateio" IS NOT NULL OR "codigo_referencia" IS NOT NULL`)).toBe("0");
  });

  it("o único recusa o mesmo número na mesma regra; nulos e outras regras não conflitam", () => {
    sql(`INSERT INTO "${T}" VALUES ('n1', 'e1', 'CP-4', 'Seguro — dez/2026', 'r2', 2026, 12, 1), ('n2', 'e1', 'CP-5', 'Seguro — jan/2027', 'r2', 2027, 1, 2)`);
    expect(() => sql(`INSERT INTO "${T}" VALUES ('n3', 'e1', 'CP-6', 'Seguro — fev/2027', 'r2', 2027, 2, 2)`)).toThrow(/duplicate key/);
    sql(`INSERT INTO "${T}" VALUES ('n4', 'e1', 'CP-7', 'Aluguel do galpão — fev/2027', 'r1', 2027, 2, 2)`);
    sql(`UPDATE "${R}" SET "rateio" = '[{"categoriaId":"c1","valor":60,"percentual":60,"centros":[]}]', "codigo_referencia" = 'CTR-9' WHERE "id" = 'r2'`);
    expect(sql(`SELECT "rateio"->0->>'categoriaId' FROM "${R}" WHERE "id" = 'r2'`)).toBe("c1");
    expect(() => sql(`UPDATE "${R}" SET "codigo_referencia" = repeat('x', 61) WHERE "id" = 'r2'`)).toThrow(/too long/);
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
    for (const t of [R, T]) {
      const minhas = colunas(SCHEMA, t).split("\n").filter((l) => NOVAS[t].test(l));
      expect(minhas).toHaveLength(t === R ? 5 : 1);
      expect(minhas).toEqual(colunas(PRISMA, t).split("\n").filter((l) => NOVAS[t].test(l)));
    }
    const idx = (s: string) => indices(s, T).replaceAll(`${s}.`, "").split("\n").filter((i) => /recorrencia_numero/.test(i));
    expect(idx(SCHEMA)).toHaveLength(1);
    expect(idx(SCHEMA)).toEqual(idx(PRISMA));
  });
});
