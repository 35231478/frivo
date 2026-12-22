/**
 * O SQL de produção (prisma/sql/2027-05-17_plano_categorias.sql) rodado de verdade num PostgreSQL descartável,
 * POR CIMA de um banco com categorias e contas já em uso:
 *  - acrescenta quatro colunas e um índice em "categorias_financeiras", a CHECK do tipo, a FK do grupo e a tabela
 *    "categorias_padrao", e mais nada;
 *  - as categorias que já existem ficam iguais, com tipo vazio ("A classificar") e fora de grupo; nenhuma conta muda;
 *  - nenhum INSERT nem UPDATE: "categorias_padrao" nasce vazia (os dados ficam no arquivo separado, testado em
 *    sql-plano-categorias-dados.test.ts);
 *  - é idempotente (roda três vezes, com dados gravados, sem erro e sem mudar nada — nem a configuração que alguém
 *    gravou depois);
 *  - dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-plano-categorias
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-05-17_plano_categorias.sql");
const SCHEMA = `teste_pc_sql_${process.pid}`;
const PRISMA = `teste_pc_prisma_${process.pid}`;
const T = "categorias_financeiras";
const NOVAS = /^(tipo|grupo|grupo_id|codigo) /;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

/** Produção hoje, reduzida ao que o arquivo toca */
const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "categorias_financeiras" (
    "id" TEXT PRIMARY KEY,
    "empresa_id" TEXT NOT NULL REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "nome" TEXT NOT NULL,
    "cor" TEXT NOT NULL DEFAULT '#64748B',
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE "contas_receber" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "categoria_id" TEXT, "categoria" TEXT, "valor" DECIMAL(12,2) NOT NULL);
  INSERT INTO "empresas" VALUES ('e1', 'Clima Total'), ('e2', 'Frio Norte'), ('e3', 'Sem contrato');
  INSERT INTO "categorias_financeiras" ("id", "empresa_id", "nome", "ativo", "criado_em") VALUES
    ('k1', 'e1', 'Contrato', true, '2026-01-10'),
    ('k0', 'e1', 'Contrato', true, '2026-01-05'),
    ('kx', 'e1', 'Contrato', false, '2025-12-01'),
    ('s1', 'e1', 'Serviços avulsos', true, '2026-01-01'),
    ('k2', 'e2', 'contrato', true, '2026-01-01'),
    ('k3', 'e2', 'Contrato', false, '2026-01-01'),
    ('a3', 'e3', 'Aluguel', true, '2026-01-01');
  INSERT INTO "contas_receber" VALUES ('cr1', 'e1', 'k0', 'Contrato', 1850.00), ('cr2', 'e1', 's1', 'Serviços avulsos', 616.68), ('cr3', 'e2', NULL, 'Contrato', 10.00);
`;

const colunas = (schema: string, tabela: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(character_maximum_length::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ORDER BY column_name`);
const indices = (schema: string, tabela: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${tabela}' ORDER BY indexname`);
const restricoes = (schema: string, tabela: string) => sql(`SELECT conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = to_regclass('${schema}."${tabela}"') ORDER BY conname`);
const tabelas = () => sql(`SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`);
const linhas = (tabela: string, cols = "*") => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM (SELECT ${cols} FROM "${tabela}") t`);
const padroes = () => sql(`SELECT string_agg("empresa_id" || ':' || "operacao" || '=' || "categoria_id", ',' ORDER BY "empresa_id") FROM "categorias_padrao"`);
const retrato = () => [T, "categorias_padrao", "contas_receber", "empresas"].map((t) => `${t}\n${colunas(SCHEMA, t)}\n${indices(SCHEMA, t)}\n${restricoes(SCHEMA, t)}\n${linhas(t, t === "categorias_padrao" ? `"id","empresa_id","operacao","categoria_id"` : "*")}`).join("\n=====\n");

describe.skipIf(!URL)("SQL de produção: plano de categorias (PostgreSQL real)", () => {
  let antes = { colunas: [] as string[], indices: [] as string[], categorias: "", contas: "", empresas: "" };

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    antes = {
      colunas: colunas(SCHEMA, T).split("\n"), indices: indices(SCHEMA, T).split("\n"),
      categorias: linhas(T), contas: linhas("contas_receber"), empresas: linhas("empresas"),
    };
    psql(["-f", ARQUIVO]);
  }, 120_000);

  afterAll(() => {
    if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("acrescenta só as quatro colunas, o índice, a CHECK, a FK do grupo e a tabela nova", () => {
    expect(tabelas()).toBe("categorias_financeiras,categorias_padrao,contas_receber,empresas");
    const agora = colunas(SCHEMA, T).split("\n");
    expect(antes.colunas.every((x) => agora.includes(x))).toBe(true);
    expect(agora.filter((x) => !antes.colunas.includes(x))).toEqual([
      "codigo character varying varchar YES - 20",
      "grupo boolean bool NO false -",
      "grupo_id text text YES - -",
      "tipo text text YES - -",
    ]);
    expect(indices(SCHEMA, T).split("\n").filter((i) => !antes.indices.includes(i)))
      .toEqual(["CREATE INDEX categorias_financeiras_empresa_id_tipo_idx ON categorias_financeiras USING btree (empresa_id, tipo)"]);
    const r = restricoes(SCHEMA, T);
    expect(r).toContain(`categorias_financeiras_grupo_id_fkey FOREIGN KEY (grupo_id) REFERENCES categorias_financeiras(id) ON UPDATE CASCADE ON DELETE RESTRICT`);
    expect(r).toContain(`categorias_financeiras_tipo_check CHECK (((tipo IS NULL) OR (tipo = ANY (ARRAY['RECEITA'::text, 'DESPESA'::text]))))`);
    expect(restricoes(SCHEMA, "categorias_padrao")).toContain("categorias_padrao_categoria_id_fkey FOREIGN KEY (categoria_id) REFERENCES categorias_financeiras(id) ON UPDATE CASCADE ON DELETE CASCADE");
  });

  it("nenhuma categoria nem conta muda: todas ficam A classificar (tipo vazio) e fora de grupo", () => {
    expect(linhas(T, `"id","empresa_id","nome","cor","ativo","criado_em"`)).toBe(antes.categorias);
    expect(linhas("contas_receber")).toBe(antes.contas);
    expect(linhas("empresas")).toBe(antes.empresas);
    expect(sql(`SELECT count(*) FROM "${T}" WHERE "tipo" IS NOT NULL OR "grupo" OR "grupo_id" IS NOT NULL OR "codigo" IS NOT NULL`)).toBe("0");
  });

  it("nenhum INSERT: a tabela das categorias padrão nasce vazia (os dados ficam no arquivo separado)", () => {
    expect(sql(`SELECT count(*) FROM "categorias_padrao"`)).toBe("0");
  });

  it("CHECK do tipo e trava do grupo: tipo fora da lista recusa; grupo com categoria dentro não sai", () => {
    expect(() => sql(`UPDATE "${T}" SET "tipo" = 'OUTRO' WHERE "id" = 's1'`)).toThrow(/categorias_financeiras_tipo_check/);
    sql(`INSERT INTO "${T}" ("id", "empresa_id", "nome", "tipo", "grupo", "codigo") VALUES ('g1', 'e1', 'Receitas', 'RECEITA', true, '3.01')`);
    sql(`UPDATE "${T}" SET "tipo" = 'RECEITA', "grupo_id" = 'g1' WHERE "id" = 's1'`);
    expect(() => sql(`DELETE FROM "${T}" WHERE "id" = 'g1'`)).toThrow(/categorias_financeiras_grupo_id_fkey/);
    expect(() => sql(`UPDATE "${T}" SET "codigo" = repeat('9', 21) WHERE "id" = 'g1'`)).toThrow(/too long/);
  });

  it("é idempotente: roda de novo, com dados gravados e o padrão trocado depois, sem erro e sem mudar nada", () => {
    sql(`INSERT INTO "categorias_padrao" ("id", "empresa_id", "operacao", "categoria_id", "atualizado_em") VALUES ('p1', 'e1', 'CONTRATO', 's1', CURRENT_TIMESTAMP)`);
    const antesDeRodar = retrato();
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]);
    expect(retrato()).toBe(antesDeRodar);
    expect(padroes()).toBe("e1:CONTRATO=s1");
  });

  it("dá exatamente o que o Prisma espera (comparado com `prisma db push`)", () => {
    execFileSync("psql", [URL!, "-q", "-c", `CREATE SCHEMA ${PRISMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}` }, stdio: "pipe",
    });
    const minhas = colunas(SCHEMA, T).split("\n").filter((l) => NOVAS.test(l));
    expect(minhas).toHaveLength(4);
    expect(minhas).toEqual(colunas(PRISMA, T).split("\n").filter((l) => NOVAS.test(l)));
    expect(colunas(SCHEMA, "categorias_padrao")).toBe(colunas(PRISMA, "categorias_padrao"));
    expect(indices(SCHEMA, "categorias_padrao")).toBe(indices(PRISMA, "categorias_padrao"));
    const idx = (s: string) => indices(s, T).split("\n").filter((i) => /tipo/.test(i));
    expect(idx(SCHEMA)).toEqual(idx(PRISMA));
    // As FKs com o nome e as ações que o Prisma cria (a CHECK é só do SQL: o Prisma não declara CHECK)
    const fks = (s: string, t: string) => restricoes(s, t).replaceAll(`${s}.`, "").split("\n").filter((x) => /_fkey /.test(x) && /grupo_id|categoria_id|empresa_id/.test(x));
    expect(fks(SCHEMA, "categorias_padrao")).toEqual(fks(PRISMA, "categorias_padrao"));
    // Só a FK deste SQL: a `dre_grupo_id` (#1355) vem do SQL dos grupos da DRE, que este teste não roda
    const doGrupo = (x: string) => /^categorias_financeiras_grupo_id_fkey /.test(x);
    expect(fks(SCHEMA, T).filter(doGrupo)).toHaveLength(1);
    expect(fks(SCHEMA, T).filter(doGrupo)).toEqual(fks(PRISMA, T).filter(doGrupo));
  });
});
