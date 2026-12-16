/**
 * O SQL de produção (prisma/sql/2027-05-20_nova_despesa.sql) rodado de verdade num PostgreSQL descartável,
 * POR CIMA de um banco com contas a pagar já em uso:
 *  - acrescenta CINCO colunas opcionais, DOIS índices e UMA FK (para a própria tabela) em "contas_pagar", e mais nada;
 *  - as contas que já existem continuam iguais, linha por linha, com as colunas novas vazias;
 *  - a FK recusa parcela de lançamento que não existe e não deixa apagar o lançamento que tem parcelas;
 *  - é idempotente (roda três vezes, com dados gravados, sem erro e sem mudar nada);
 *  - dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-nova-despesa
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-05-20_nova_despesa.sql");
const SCHEMA = `teste_nd_sql_${process.pid}`;
const PRISMA = `teste_nd_prisma_${process.pid}`;
const T = "contas_pagar";
const NOVAS = /^(data_competencia|codigo_referencia|lancamento_id|parcela_numero|parcela_total) /;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

/** Produção hoje, reduzida ao que o arquivo toca: contas a pagar já em uso */
const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "contas_pagar" (
    "id" TEXT PRIMARY KEY,
    "empresa_id" TEXT NOT NULL,
    "numero" TEXT NOT NULL,
    "fornecedor" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "valor_total" DECIMAL(12,2) NOT NULL,
    "data_vencimento" TIMESTAMP(3),
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE UNIQUE INDEX "contas_pagar_numero_empresa_id_key" ON "contas_pagar" ("numero", "empresa_id");
  INSERT INTO "empresas" VALUES ('e1', 'Clima Total');
  INSERT INTO "contas_pagar" ("id", "empresa_id", "numero", "fornecedor", "descricao", "valor_total", "data_vencimento")
    VALUES ('cp1', 'e1', 'CP-1', 'Imobiliária Exemplo', 'Aluguel do galpão', 4200.00, '2026-12-05'),
           ('cp2', 'e1', 'CP-2', 'Distribuidora Exemplo', 'Compra NF 4471 — parcela 2/3', 1120.00, NULL);
`;

const colunas = (schema: string, tabela: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(character_maximum_length::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ORDER BY column_name`);
const indices = (schema: string, tabela: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${tabela}' ORDER BY indexname`);
const fks = (schema: string) => sql(`SELECT conname || ' ' || pg_get_constraintdef(c.oid) FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
  WHERE n.nspname = '${schema}' AND c.conrelid = '"${schema}"."${T}"'::regclass AND c.contype = 'f' AND conname LIKE '%lancamento%' ORDER BY conname`);
const tabelas = () => sql(`SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`);
const linhas = (tabela: string) => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM "${tabela}" t`);
const retrato = () => ["empresas", T].map((t) => `${t}\n${colunas(SCHEMA, t)}\n${indices(SCHEMA, t)}\n${linhas(t)}`).join("\n=====\n") + `\n${fks(SCHEMA)}`;

describe.skipIf(!URL)("SQL de produção: Nova despesa (PostgreSQL real)", () => {
  let antes = { tabelas: "", empresas: "", colunas: [] as string[], indices: [] as string[], contas: "" };

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    antes = {
      tabelas: tabelas(),
      empresas: `${colunas(SCHEMA, "empresas")}\n${indices(SCHEMA, "empresas")}\n${linhas("empresas")}`,
      colunas: colunas(SCHEMA, T).split("\n"),
      indices: indices(SCHEMA, T).split("\n"),
      contas: sql(`SELECT string_agg("id" || '|' || "descricao" || '|' || "valor_total" || '|' || coalesce("data_vencimento"::text, '-'), ',' ORDER BY "id") FROM "${T}"`),
    };
    psql(["-f", ARQUIVO]);
  }, 120_000);

  afterAll(() => {
    if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("acrescenta só as cinco colunas, os dois índices e a FK; nenhuma tabela nova, nenhuma outra muda", () => {
    expect(tabelas()).toBe(antes.tabelas);
    expect(`${colunas(SCHEMA, "empresas")}\n${indices(SCHEMA, "empresas")}\n${linhas("empresas")}`).toBe(antes.empresas);
    const agora = colunas(SCHEMA, T).split("\n");
    expect(agora.filter((c) => !antes.colunas.includes(c))).toEqual([
      "codigo_referencia character varying varchar YES - 60",
      "data_competencia date date YES - -",
      "lancamento_id text text YES - -",
      "parcela_numero integer int4 YES - -",
      "parcela_total integer int4 YES - -",
    ]);
    expect(antes.colunas.every((c) => agora.includes(c))).toBe(true);
    const novos = indices(SCHEMA, T).split("\n").filter((i) => !antes.indices.includes(i));
    expect(novos).toEqual([
      "CREATE INDEX contas_pagar_empresa_id_data_competencia_idx ON contas_pagar USING btree (empresa_id, data_competencia)",
      "CREATE INDEX contas_pagar_lancamento_id_idx ON contas_pagar USING btree (lancamento_id)",
    ]);
    expect(fks(SCHEMA)).toBe("contas_pagar_lancamento_id_fkey FOREIGN KEY (lancamento_id) REFERENCES contas_pagar(id) ON UPDATE CASCADE ON DELETE RESTRICT");
  });

  it("as contas que já existiam continuam iguais, com as colunas novas vazias", () => {
    expect(sql(`SELECT string_agg("id" || '|' || "descricao" || '|' || "valor_total" || '|' || coalesce("data_vencimento"::text, '-'), ',' ORDER BY "id") FROM "${T}"`)).toBe(antes.contas);
    expect(sql(`SELECT count(*) FROM "${T}" WHERE "data_competencia" IS NOT NULL OR "codigo_referencia" IS NOT NULL OR "lancamento_id" IS NOT NULL OR "parcela_numero" IS NOT NULL OR "parcela_total" IS NOT NULL`)).toBe("0");
  });

  it("parcelas apontam para a 1ª (inclusive ela); a FK recusa lançamento que não existe e não deixa apagar o que tem parcelas", () => {
    sql(`INSERT INTO "${T}" ("id", "empresa_id", "numero", "fornecedor", "descricao", "valor_total", "lancamento_id", "parcela_numero", "parcela_total", "data_competencia", "codigo_referencia")
      VALUES ('p1', 'e1', 'CP-3/1', '', 'Reforma', 100.00, 'p1', 1, 2, '2026-12-09', 'NF-88'),
             ('p2', 'e1', 'CP-3/2', '', 'Reforma', 100.00, 'p1', 2, 2, '2026-12-09', 'NF-88')`);
    expect(sql(`SELECT string_agg("parcela_numero" || '/' || "parcela_total", ',' ORDER BY "id") FROM "${T}" WHERE "lancamento_id" = 'p1'`)).toBe("1/2,2/2");
    expect(() => sql(`INSERT INTO "${T}" ("id", "empresa_id", "numero", "fornecedor", "descricao", "valor_total", "lancamento_id") VALUES ('x', 'e1', 'CP-9', '', 'x', 1, 'nao-existe')`)).toThrow(/foreign key/);
    expect(() => sql(`DELETE FROM "${T}" WHERE "id" = 'p1'`)).toThrow(/foreign key/);
    expect(() => sql(`UPDATE "${T}" SET "codigo_referencia" = repeat('x', 61) WHERE "id" = 'p2'`)).toThrow(/too long/);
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
    expect(minhas).toHaveLength(5);
    expect(minhas).toEqual(doPrisma);
    const idx = (s: string) => indices(s, T).replaceAll(`${s}.`, "").split("\n").filter((i) => /data_competencia|lancamento_id/.test(i));
    expect(idx(SCHEMA)).toEqual(idx(PRISMA));
    expect(fks(SCHEMA)).toBe(fks(PRISMA).replaceAll(`${PRISMA}.`, ""));
  });
});
