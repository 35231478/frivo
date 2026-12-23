/**
 * NOVO CADASTRO: o SQL de produção (prisma/sql/2027-07-07_cadastro_completo.sql) rodado de verdade num PostgreSQL
 * descartável, por cima de cadastros que já existem: só cria colunas vazias, não muda nenhuma linha, roda três vezes sem
 * erro, e as colunas são as que o Prisma espera.
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/frivo_teste" npx vitest run tests/unit/sql-cadastro-completo
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-07_cadastro_completo.sql");
const SCHEMA = `teste_sql_cadastro_completo_${process.pid}`;
const psql = (...args: string[]) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();
const sql = (q: string) => psql("-c", q);
const comandos = fs.readFileSync(ARQUIVO, "utf8").replace(/--.*$/gm, "").split(";").map((c) => c.trim()).filter((c) => c && !/^(BEGIN|COMMIT)$/.test(c));
const novas = (tabela: string) => comandos.flatMap((c) => { const m = c.match(new RegExp(`^ALTER TABLE "${tabela}" ADD COLUMN IF NOT EXISTS "([a-z_]+)" (TEXT|DATE)$`)); return m ? [m[1]] : []; });
const colunas = (tabela: string) => sql(`SELECT column_name FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = '${tabela}' ORDER BY ordinal_position`).split("\n");

it("o arquivo só acrescenta coluna, e o schema do Prisma tem as mesmas", () => {
  expect(novas("clientes")).toEqual(["codigo", "rg", "data_nascimento"]);
  expect(novas("fornecedores")).toHaveLength(17);
  expect(comandos).toHaveLength(20);
  const schema = fs.readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
  for (const [modelo, tabela] of [["Cliente", "clientes"], ["Fornecedor", "fornecedores"]]) {
    const texto = schema.match(new RegExp(`model ${modelo} \\{[\\s\\S]*?\\n\\}`))![0];
    for (const c of novas(tabela)) expect(c.includes("_") ? texto.includes(`@map("${c}")`) : new RegExp(`^  ${c}\\s+String\\?`, "m").test(texto), `${tabela}.${c}`).toBe(true);
  }
});

describe.skipIf(!URL)("SQL de produção: cadastro completo (PostgreSQL real)", () => {
  beforeAll(() => {
    psql("-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`);
    sql(`CREATE TABLE "clientes" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL); CREATE TABLE "fornecedores" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
      INSERT INTO "clientes" VALUES ('c1', 'Clínica Exemplo'); INSERT INTO "fornecedores" VALUES ('f1', 'Peças Exemplo');`);
  });
  afterAll(() => { psql("-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`); });

  it("três vezes: colunas novas e vazias; os cadastros não mudam; valor gravado entre as rodadas fica", () => {
    psql("-f", ARQUIVO);
    for (const t of ["clientes", "fornecedores"]) {
      expect(colunas(t)).toEqual(["id", "nome", ...novas(t)]);
      expect(sql(`SELECT count(*) FROM "${t}" WHERE ${novas(t).map((c) => `"${c}" IS NULL`).join(" AND ")}`)).toBe("1");
    }
    sql(`UPDATE "clientes" SET "codigo" = 'C-1', "data_nascimento" = '1990-05-20'`);
    psql("-f", ARQUIVO); psql("-f", ARQUIVO);
    expect(sql(`SELECT "nome" || '|' || "codigo" || '|' || "data_nascimento" FROM "clientes"`)).toBe("Clínica Exemplo|C-1|1990-05-20");
  });
});
