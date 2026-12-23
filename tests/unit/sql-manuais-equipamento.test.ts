/**
 * O SQL de produção (prisma/sql/2027-07-03_manuais_equipamento.sql) rodado de verdade num PostgreSQL descartável,
 * POR CIMA de um banco com empresas já em uso:
 *  - cria só as três tabelas dos manuais (manuais_equipamento, manuais_paginas, manuais_codigos), com índices e FKs;
 *  - nenhuma empresa muda; nenhum INSERT nem UPDATE (as tabelas nascem vazias);
 *  - as travas: a empresa sai e os manuais saem junto; o manual sai e as páginas e os códigos saem junto;
 *  - é idempotente (roda três vezes, com manual gravado, sem erro e sem mudar nada);
 *  - dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`).
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/sql-manuais-equipamento
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-03_manuais_equipamento.sql");
const SCHEMA = `teste_man_sql_${process.pid}`;
const PRISMA = `teste_man_prisma_${process.pid}`;
const NOVAS = ["manuais_codigos", "manuais_equipamento", "manuais_paginas"];

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

/** Produção hoje, reduzida ao que o arquivo toca */
const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  INSERT INTO "empresas" VALUES ('e1', 'Polar Clima'), ('e2', 'Rival Frio');
`;

const colunas = (schema: string, tabela: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(character_maximum_length::text, '-') || ' ' || coalesce(numeric_precision::text, '-') || ',' || coalesce(numeric_scale::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ORDER BY column_name`);
const indices = (schema: string, tabela: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${tabela}' ORDER BY indexname`);
const restricoes = (schema: string, tabela: string) => sql(`SELECT conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = to_regclass('${schema}."${tabela}"') ORDER BY conname`).replaceAll(`${schema}.`, "");
const tabelas = () => sql(`SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`);
const linhas = (tabela: string) => sql(`SELECT coalesce(string_agg(t::text, ';' ORDER BY t::text), '') FROM (SELECT * FROM "${tabela}") t`);
const retrato = () => [...NOVAS, "empresas"].map((t) => `${t}\n${colunas(SCHEMA, t)}\n${indices(SCHEMA, t)}\n${restricoes(SCHEMA, t)}\n${linhas(t)}`).join("\n=====\n");

describe.skipIf(!URL)("SQL de produção: manuais da empresa (PostgreSQL real)", () => {
  let antes = "";

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    antes = `${colunas(SCHEMA, "empresas")}\n${restricoes(SCHEMA, "empresas")}\n${linhas("empresas")}`;
    psql(["-f", ARQUIVO]);
  }, 120_000);

  afterAll(() => {
    if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("cria só as três tabelas, vazias, com as FKs; nada do que existia muda", () => {
    expect(tabelas()).toBe(`empresas,${NOVAS.join(",")}`);
    expect(`${colunas(SCHEMA, "empresas")}\n${restricoes(SCHEMA, "empresas")}\n${linhas("empresas")}`).toBe(antes);
    for (const t of NOVAS) expect(sql(`SELECT count(*) FROM "${t}"`)).toBe("0");
    expect(restricoes(SCHEMA, "manuais_equipamento")).toContain("manuais_equipamento_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON UPDATE CASCADE ON DELETE CASCADE");
    expect(restricoes(SCHEMA, "manuais_paginas")).toContain("manuais_paginas_manual_id_fkey FOREIGN KEY (manual_id) REFERENCES manuais_equipamento(id) ON UPDATE CASCADE ON DELETE CASCADE");
    expect(restricoes(SCHEMA, "manuais_codigos")).toContain("manuais_codigos_manual_id_fkey FOREIGN KEY (manual_id) REFERENCES manuais_equipamento(id) ON UPDATE CASCADE ON DELETE CASCADE");
  });

  it("um manual com página e código; idempotente com dado gravado", () => {
    sql(`INSERT INTO "manuais_equipamento" ("id", "empresa_id", "marca", "modelo", "tipo", "nome", "arquivo_nome", "arquivo_tipo", "atualizado_em")
      VALUES ('m1', 'e1', 'LG', 'ATNQ', 'PDF', 'Cassete ATNQ', 'cassete.pdf', 'application/pdf', now()), ('m2', 'e2', 'Elgin', NULL, 'TABELA', 'Elgin', 'e.csv', 'text/csv', now())`);
    sql(`INSERT INTO "manuais_paginas" VALUES ('p1', 'm1', 'e1', 7, 'E4 Falha no sensor')`);
    sql(`INSERT INTO "manuais_codigos" ("id", "manual_id", "empresa_id", "codigo", "exibicao", "descricao", "pagina") VALUES ('c1', 'm1', 'e1', 'E4', 'E4', 'Falha no sensor', 7), ('c2', 'm2', 'e2', 'E1', 'E1', 'Erro', 2)`);
    expect(sql(`SELECT "situacao" || ' ' || "custo_usd" || ' ' || "paginas" || ' ' || "arquivo_pendente" FROM "manuais_equipamento" WHERE "id" = 'm1'`)).toBe("PRONTO 0.000000 0 false");
    const antesDeRodar = retrato();
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]);
    expect(retrato()).toBe(antesDeRodar);
  });

  it("o manual sai e leva páginas e códigos; a empresa sai e leva os manuais dela", () => {
    sql(`DELETE FROM "manuais_equipamento" WHERE "id" = 'm1'`);
    expect(sql(`SELECT count(*) FROM "manuais_paginas"`)).toBe("0");
    expect(sql(`SELECT string_agg("id", ',') FROM "manuais_codigos"`)).toBe("c2");
    sql(`DELETE FROM "empresas" WHERE "id" = 'e2'`);
    expect(sql(`SELECT count(*) FROM "manuais_equipamento"`)).toBe("0");
    expect(sql(`SELECT count(*) FROM "manuais_codigos"`)).toBe("0");
  });

  it("dá exatamente o que o Prisma espera (comparado com `prisma db push`)", () => {
    execFileSync("psql", [URL!, "-q", "-c", `CREATE SCHEMA ${PRISMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}` }, stdio: "pipe",
    });
    for (const t of NOVAS) {
      expect(colunas(SCHEMA, t), t).toBe(colunas(PRISMA, t));
      expect(indices(SCHEMA, t), t).toBe(indices(PRISMA, t));
      expect(restricoes(SCHEMA, t), t).toBe(restricoes(PRISMA, t));
    }
  });
});
