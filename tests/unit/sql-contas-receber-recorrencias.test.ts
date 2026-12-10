/**
 * O SQL de produção (prisma/sql/2027-05-21_contas_receber_recorrencias.sql) rodado de verdade num PostgreSQL
 * descartável, POR CIMA de um banco com contas a receber já em uso:
 *  - cria só a tabela da regra ("contas_receber_recorrencias") e as duas colunas da ocorrência em "contas_receber"
 *    ("recorrencia_id" e "recorrencia_numero"), com o índice único e as FKs;
 *  - nenhuma conta muda; nenhum INSERT nem UPDATE (a tabela nasce vazia, as colunas novas ficam vazias);
 *  - as travas: o mesmo número não entra duas vezes na regra (as contas de hoje, com as colunas vazias, não
 *    conflitam); a regra tem sempre fim (de 1 a 120 ocorrências); a regra sai e as contas ficam, sem o vínculo;
 *  - é idempotente (roda três vezes, com regra gravada, sem erro e sem mudar nada);
 *  - dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`; o CHECK é só do SQL).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-contas-receber-recorrencias
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-05-21_contas_receber_recorrencias.sql");
const SCHEMA = `teste_rec_sql_${process.pid}`;
const PRISMA = `teste_rec_prisma_${process.pid}`;
const R = "contas_receber_recorrencias";
const CR = "contas_receber";
const CHECK = `${R}_ocorrencias_check`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

/** Produção hoje, reduzida ao que o arquivo toca */
const BASE = `
  CREATE TYPE "FormaPagamento" AS ENUM ('BOLETO', 'PIX', 'TRANSFERENCIA', 'DINHEIRO', 'CARTAO', 'CHEQUE');
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "clientes" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE, "nome" TEXT NOT NULL);
  CREATE TABLE "categorias_financeiras" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "nome" TEXT NOT NULL);
  CREATE TABLE "centros_custo" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "nome" TEXT NOT NULL);
  CREATE TABLE "contas_bancarias" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "nome" TEXT NOT NULL);
  CREATE TABLE "contas_receber" (
    "id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "cliente_id" TEXT NOT NULL REFERENCES "clientes" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "numero" TEXT NOT NULL, "descricao" TEXT NOT NULL, "valor" DECIMAL(12,2) NOT NULL
  );
  INSERT INTO "empresas" VALUES ('e1', 'Clima Total'), ('e2', 'Frio Norte');
  INSERT INTO "clientes" VALUES ('c1', 'e1', 'Hospital Santa Luzia'), ('c2', 'e2', 'Padaria Central');
  INSERT INTO "categorias_financeiras" VALUES ('loc', 'e1', 'Locação de equipamentos');
  INSERT INTO "centros_custo" VALUES ('manut', 'e1', 'Manutenção');
  INSERT INTO "contas_bancarias" VALUES ('cb1', 'e1', 'Conta principal');
  INSERT INTO "contas_receber" VALUES ('cr1', 'e1', 'c1', 'CR-1', 'Manutenção corretiva', 1850.00), ('cr2', 'e1', 'c1', 'CR-2', 'Visita', 10.00),
    ('cr3', 'e2', 'c2', 'CR-1', 'Contrato', 99.90);
`;

const colunas = (schema: string, tabela: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ',' || coalesce(numeric_scale::text, '-') || ' ' || coalesce(character_maximum_length::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, tabela: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${tabela}' ORDER BY indexname`);
const restricoes = (schema: string, tabela: string, semCheck = false) => sql(`SELECT conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = to_regclass('${schema}."${tabela}"')${semCheck ? " AND contype <> 'c'" : ""} ORDER BY conname`).replaceAll(`${schema}.`, "");
const tabelas = () => sql(`SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`);
const linhas = (tabela: string) => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM (SELECT * FROM "${tabela}") t`);
const retrato = () => [R, CR, "clientes", "empresas"].map((t) => `${t}\n${colunas(SCHEMA, t)}\n${indices(SCHEMA, t)}\n${restricoes(SCHEMA, t)}\n${linhas(t)}`).join("\n=====\n");
const regra = (id: string, ocorrencias: number | string) => `INSERT INTO "${R}" ("id", "empresa_id", "cliente_id", "descricao", "valor", "categoria_id", "centro_custo_id", "conta_bancaria_id",
  "forma_pagamento", "rateio", "dia_vencimento", "primeiro_vencimento", "competencia_inicial", "ocorrencias", "atualizado_em")
  VALUES ('${id}', 'e1', 'c1', 'Locação de 2 splits', 980, 'loc', 'manut', 'cb1', 'BOLETO', '[{"categoriaId":"loc","percentual":100,"centros":[]}]', 10,
  '2027-01-10', '2027-01-01', ${ocorrencias}, now())`;

describe.skipIf(!URL)("SQL de produção: repetir lançamento nas contas a receber (PostgreSQL real)", () => {
  let antes = "";

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    antes = ["clientes", "empresas", "categorias_financeiras", "centros_custo", "contas_bancarias"].map((t) => `${colunas(SCHEMA, t)}\n${restricoes(SCHEMA, t)}\n${linhas(t)}`).join("\n")
      + linhas(CR);
    psql(["-f", ARQUIVO]);
  }, 120_000);

  afterAll(() => {
    if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("cria a tabela da regra e as duas colunas da ocorrência; nada do que existia muda e nada é gravado", () => {
    expect(tabelas()).toBe(`categorias_financeiras,centros_custo,clientes,contas_bancarias,${CR},${R},empresas`);
    // As contas de hoje: as mesmas linhas, agora com as duas colunas novas vazias
    expect(["clientes", "empresas", "categorias_financeiras", "centros_custo", "contas_bancarias"].map((t) => `${colunas(SCHEMA, t)}\n${restricoes(SCHEMA, t)}\n${linhas(t)}`).join("\n")
      + sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM (SELECT "id", "empresa_id", "cliente_id", "numero", "descricao", "valor" FROM "${CR}") t`)).toBe(antes);
    expect(sql(`SELECT count(*) FROM "${CR}" WHERE "recorrencia_id" IS NOT NULL OR "recorrencia_numero" IS NOT NULL`)).toBe("0");
    expect(colunas(SCHEMA, CR).split("\n").filter((l) => l.startsWith("recorrencia"))).toEqual([
      "recorrencia_id text text YES - -,- -",
      "recorrencia_numero integer int4 YES - 32,0 -",
    ]);
    expect(colunas(SCHEMA, R).split("\n")).toEqual([
      "ajuste_dia_nao_util text text NO 'MANTER'::text -,- -",
      "atualizado_em timestamp without time zone timestamp NO - -,- -",
      "categoria_id text text YES - -,- -",
      "centro_custo_id text text YES - -,- -",
      "cliente_id text text NO - -,- -",
      "codigo_referencia character varying varchar YES - -,- 60",
      "competencia_inicial date date NO - -,- -",
      "conta_bancaria_id text text YES - -,- -",
      "criado_em timestamp without time zone timestamp NO CURRENT_TIMESTAMP -,- -",
      "criado_por_id text text YES - -,- -",
      "descricao text text NO - -,- -",
      "dia_vencimento integer int4 NO - 32,0 -",
      "empresa_id text text NO - -,- -",
      "forma_pagamento USER-DEFINED FormaPagamento YES - -,- -",
      "frequencia text text NO 'MES'::text -,- -",
      "id text text NO - -,- -",
      "observacao text text YES - -,- -",
      "ocorrencias integer int4 NO - 32,0 -",
      "passo integer int4 NO 1 32,0 -",
      "primeiro_vencimento date date NO - -,- -",
      "rateio jsonb jsonb YES - -,- -",
      "valor numeric numeric NO - 12,2 -",
    ]);
    expect(indices(SCHEMA, CR)).toContain(`CREATE UNIQUE INDEX ${CR}_recorrencia_id_recorrencia_numero_key ON ${CR} USING btree (recorrencia_id, recorrencia_numero)`);
    expect(restricoes(SCHEMA, CR)).toContain(`${CR}_recorrencia_id_fkey FOREIGN KEY (recorrencia_id) REFERENCES ${R}(id) ON UPDATE CASCADE ON DELETE SET NULL`);
    const r = restricoes(SCHEMA, R);
    expect(r).toContain(`${CHECK} CHECK (((ocorrencias >= 1) AND (ocorrencias <= 120)))`);
    expect(r).toContain(`${R}_cliente_id_fkey FOREIGN KEY (cliente_id) REFERENCES clientes(id) ON UPDATE CASCADE ON DELETE RESTRICT`);
    expect(r).toContain(`${R}_categoria_id_fkey FOREIGN KEY (categoria_id) REFERENCES categorias_financeiras(id) ON UPDATE CASCADE ON DELETE SET NULL`);
    expect(r).toContain(`${R}_conta_bancaria_id_fkey FOREIGN KEY (conta_bancaria_id) REFERENCES contas_bancarias(id) ON UPDATE CASCADE ON DELETE SET NULL`);
    expect(sql(`SELECT count(*) FROM "${R}"`)).toBe("0");
  });

  it("as travas: sempre com fim (1 a 120); o mesmo número não entra duas vezes na regra; as contas de hoje não conflitam", () => {
    expect(() => sql(regra("sem-fim", "NULL"))).toThrow(/null value in column "ocorrencias"/);
    expect(() => sql(regra("demais", 121))).toThrow(new RegExp(CHECK));
    expect(() => sql(regra("zero", 0))).toThrow(new RegExp(CHECK));
    sql(regra("r1", 12));
    sql(`UPDATE "${CR}" SET "recorrencia_id" = 'r1', "recorrencia_numero" = 1 WHERE "id" = 'cr1'`);
    expect(() => sql(`UPDATE "${CR}" SET "recorrencia_id" = 'r1', "recorrencia_numero" = 1 WHERE "id" = 'cr2'`)).toThrow(/recorrencia_id_recorrencia_numero_key/);
    sql(`UPDATE "${CR}" SET "recorrencia_id" = 'r1', "recorrencia_numero" = 2 WHERE "id" = 'cr2'`);
    // Sem regra (as contas de hoje): nulos não conflitam
    sql(`INSERT INTO "${CR}" ("id", "empresa_id", "cliente_id", "numero", "descricao", "valor") VALUES ('cr4', 'e1', 'c1', 'CR-4', 'Avulsa', 5), ('cr5', 'e1', 'c1', 'CR-5', 'Avulsa', 6)`);
    expect(() => sql(`UPDATE "${CR}" SET "recorrencia_id" = 'nao-existe', "recorrencia_numero" = 1 WHERE "id" = 'cr4'`)).toThrow(/recorrencia_id_fkey/);
    // O cliente com regra não sai (RESTRICT)
    expect(() => sql(`DELETE FROM "clientes" WHERE "id" = 'c1'`)).toThrow(/fkey/);
  });

  it("é idempotente: roda de novo, com regra gravada, sem erro e sem mudar nada", () => {
    const antesDeRodar = retrato();
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]);
    expect(retrato()).toBe(antesDeRodar);
  });

  it("a regra sai e as contas ficam (sem o vínculo); a categoria sai e a regra fica sem ela", () => {
    sql(`DELETE FROM "categorias_financeiras" WHERE "id" = 'loc'`);
    expect(sql(`SELECT coalesce("categoria_id", '-') FROM "${R}" WHERE "id" = 'r1'`)).toBe("-");
    sql(`DELETE FROM "${R}" WHERE "id" = 'r1'`);
    expect(sql(`SELECT count(*) FROM "${CR}" WHERE "id" IN ('cr1', 'cr2')`)).toBe("2");
    expect(sql(`SELECT count(*) FROM "${CR}" WHERE "recorrencia_id" IS NOT NULL`)).toBe("0");
  });

  it("dá exatamente o que o Prisma espera (comparado com `prisma db push`)", () => {
    execFileSync("psql", [URL!, "-q", "-c", `CREATE SCHEMA ${PRISMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}` }, stdio: "pipe",
    });
    expect(colunas(SCHEMA, R)).toBe(colunas(PRISMA, R));
    expect(indices(SCHEMA, R)).toBe(indices(PRISMA, R));
    // O CHECK das ocorrências é só do SQL (o Prisma não descreve CHECK)
    expect(restricoes(SCHEMA, R, true)).toBe(restricoes(PRISMA, R, true));
    // Na conta: as duas colunas, o índice único e a FK
    const soNovas = (t: string) => t.split("\n").filter((l) => l.includes("recorrencia")).join("\n");
    expect(soNovas(colunas(SCHEMA, CR))).toBe(soNovas(colunas(PRISMA, CR)));
    expect(soNovas(indices(SCHEMA, CR))).toBe(soNovas(indices(PRISMA, CR)));
    expect(soNovas(restricoes(SCHEMA, CR))).toBe(soNovas(restricoes(PRISMA, CR)));
  });
});
