/**
 * O SQL de produção (prisma/sql/2027-07-05_transferencia_conta_anexos.sql) rodado de verdade num PostgreSQL descartável,
 * POR CIMA de um banco com transferências e usuários já em uso:
 *  - cria só a tabela dos anexos ("transferencia_conta_anexos"), com índices e FKs;
 *  - nenhuma transferência, usuário ou empresa muda; nenhum INSERT nem UPDATE (a tabela nasce vazia);
 *  - as travas: a transferência sai e os anexos saem junto; o usuário sai e o anexo fica, sem autor;
 *  - é idempotente (roda três vezes, com anexo gravado, sem erro e sem mudar nada);
 *  - dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-transferencia-anexos
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-05_transferencia_conta_anexos.sql");
const SCHEMA = `teste_tra_sql_${process.pid}`;
const PRISMA = `teste_tra_prisma_${process.pid}`;
const A = "transferencia_conta_anexos";

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

/** Produção hoje, reduzida ao que o arquivo toca */
const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "usuarios" (
    "id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "nome" TEXT NOT NULL
  );
  CREATE TABLE "transferencias_contas" (
    "id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "descricao" TEXT NOT NULL, "valor_total" DECIMAL(12,2) NOT NULL, "observacao" TEXT
  );
  INSERT INTO "empresas" VALUES ('e1', 'Clima Total'), ('e2', 'Frio Norte');
  INSERT INTO "usuarios" VALUES ('u1', 'e1', 'Ana'), ('u2', 'e1', 'Bruno');
  INSERT INTO "transferencias_contas" VALUES ('cp1', 'e1', 'Manutenção preventiva', 1850.00, 'Pedido 4471'), ('cp2', 'e1', 'Peças', 10.00, NULL), ('cp3', 'e2', 'Contrato', 99.90, NULL);
`;

const colunas = (schema: string, tabela: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ',' || coalesce(numeric_scale::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ORDER BY column_name`);
const indices = (schema: string, tabela: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${tabela}' ORDER BY indexname`);
const restricoes = (schema: string, tabela: string) => sql(`SELECT conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = to_regclass('${schema}."${tabela}"') ORDER BY conname`).replaceAll(`${schema}.`, "");
const tabelas = () => sql(`SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`);
const linhas = (tabela: string) => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM (SELECT * FROM "${tabela}") t`);
const EXISTENTES = ["transferencias_contas", "usuarios", "empresas"];
const retrato = () => [A, ...EXISTENTES]
  .map((t) => `${t}\n${colunas(SCHEMA, t)}\n${indices(SCHEMA, t)}\n${restricoes(SCHEMA, t)}\n${linhas(t)}`).join("\n=====\n");

describe.skipIf(!URL)("SQL de produção: anexos da transferência entre contas (PostgreSQL real)", () => {
  let antes = "";

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    antes = EXISTENTES.map((t) => `${colunas(SCHEMA, t)}\n${restricoes(SCHEMA, t)}\n${linhas(t)}`).join("\n");
    psql(["-f", ARQUIVO]);
  }, 120_000);

  afterAll(() => {
    if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("cria só a tabela dos anexos, com índices e FKs; nada do que existia muda e nada é gravado", () => {
    expect(tabelas()).toBe(`empresas,${A},transferencias_contas,usuarios`);
    expect(EXISTENTES.map((t) => `${colunas(SCHEMA, t)}\n${restricoes(SCHEMA, t)}\n${linhas(t)}`).join("\n")).toBe(antes);
    expect(colunas(SCHEMA, A).split("\n")).toEqual([
      "arquivo_pendente boolean bool NO false -,-",
      "chave_arquivo text text YES - -,-",
      "conteudo text text NO ''::text -,-",
      "criado_em timestamp without time zone timestamp NO CURRENT_TIMESTAMP -,-",
      "criado_por_id text text YES - -,-",
      "empresa_id text text NO - -,-",
      "id text text NO - -,-",
      "nome text text NO - -,-",
      "sha256 text text YES - -,-",
      "tamanho integer int4 NO - 32,0",
      "tipo text text NO - -,-",
      "transferencia_id text text NO - -,-",
    ]);
    const r = restricoes(SCHEMA, A);
    expect(r).toContain(`${A}_empresa_id_fkey FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON UPDATE CASCADE ON DELETE CASCADE`);
    expect(r).toContain(`${A}_transferencia_id_fkey FOREIGN KEY (transferencia_id) REFERENCES transferencias_contas(id) ON UPDATE CASCADE ON DELETE CASCADE`);
    expect(r).toContain(`${A}_criado_por_id_fkey FOREIGN KEY (criado_por_id) REFERENCES usuarios(id) ON UPDATE CASCADE ON DELETE SET NULL`);
    expect(indices(SCHEMA, A).split("\n").map((i) => i.split(" ON ")[0])).toEqual([
      `CREATE INDEX ${A}_chave_arquivo_idx`, `CREATE INDEX ${A}_empresa_id_idx`, `CREATE UNIQUE INDEX ${A}_pkey`, `CREATE INDEX ${A}_transferencia_id_idx`,
    ]);
    expect(sql(`SELECT count(*) FROM "${A}"`)).toBe("0");
  });

  it("um anexo fora do banco: conteúdo vazio por padrão, não pendente; transferência de outra empresa é só uma FK (a rota confere)", () => {
    sql(`INSERT INTO "${A}" ("id", "empresa_id", "transferencia_id", "nome", "tipo", "tamanho", "chave_arquivo", "sha256", "criado_por_id")
      VALUES ('a1', 'e1', 'cp1', 'pedido.pdf', 'application/pdf', 1200, 'e1/transferencia-anexo/2027/07/${"0".repeat(32)}.pdf', 'abc', 'u2'),
             ('a2', 'e1', 'cp2', 'foto.png', 'image/png', 800, NULL, NULL, 'u1')`);
    expect(sql(`SELECT "conteudo" = '' AND NOT "arquivo_pendente" AND "criado_em" IS NOT NULL FROM "${A}" WHERE "id" = 'a1'`)).toBe("t");
    expect(() => sql(`INSERT INTO "${A}" ("id", "empresa_id", "transferencia_id", "nome", "tipo", "tamanho") VALUES ('a3', 'e1', 'naoexiste', 'x.pdf', 'application/pdf', 1)`)).toThrow(/transferencia_conta_anexos_transferencia_id_fkey/);
  });

  it("é idempotente: roda de novo, com anexo gravado, sem erro e sem mudar nada", () => {
    const antesDeRodar = retrato();
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]);
    expect(retrato()).toBe(antesDeRodar);
  });

  it("o usuário sai e o anexo fica sem autor; a transferência sai e os anexos dela saem junto", () => {
    sql(`DELETE FROM "usuarios" WHERE "id" = 'u2'`);
    expect(sql(`SELECT coalesce("criado_por_id", '-') FROM "${A}" WHERE "id" = 'a1'`)).toBe("-");
    sql(`DELETE FROM "transferencias_contas" WHERE "id" = 'cp1'`);
    expect(sql(`SELECT string_agg("id", ',') FROM "${A}"`)).toBe("a2");
  });

  it("dá exatamente o que o Prisma espera (comparado com `prisma db push`)", () => {
    execFileSync("psql", [URL!, "-q", "-c", `CREATE SCHEMA ${PRISMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}` }, stdio: "pipe",
    });
    expect(colunas(SCHEMA, A)).toBe(colunas(PRISMA, A));
    expect(indices(SCHEMA, A)).toBe(indices(PRISMA, A));
    expect(restricoes(SCHEMA, A)).toBe(restricoes(PRISMA, A));
  });
});
