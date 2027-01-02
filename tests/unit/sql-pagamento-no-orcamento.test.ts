/**
 * O SQL do quadro Pagamento do orçamento (prisma/sql/2027-07-30_pagamento_no_orcamento.sql) num PostgreSQL descartável, a
 * partir do banco sem a coluna: só acréscimo, pode rodar duas vezes sem desfazer a escolha e dá o que o Prisma espera.
 *   PG_TESTE_URL="postgresql://ci:ci@localhost:5432/ci" npx vitest run tests/unit/sql-pagamento-no-orcamento
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-30_pagamento_no_orcamento.sql");
const SCHEMA = `teste_sql_pag_orc_${process.pid}`;
const urlDo = `${URL}${URL?.includes("?") ? "&" : "?"}schema=${SCHEMA}`;
const psql = (args: string[]) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();
const sql = (q: string) => psql(["-c", q]);

it("só acréscimo: uma coluna nova, ligada de fábrica, dentro de BEGIN/COMMIT", () => {
  const comandos = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => l.trim() && !l.startsWith("--"));
  expect(comandos).toEqual(["BEGIN;", `ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "orcamento_pagamento_no_link" BOOLEAN NOT NULL DEFAULT true;`, "COMMIT;"]);
});

describe.skipIf(!URL)("no PostgreSQL", () => {
  beforeAll(() => {
    psql(["-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`, "-c", `CREATE SCHEMA ${SCHEMA}`]);
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo }, stdio: "pipe" });
    sql(`ALTER TABLE configuracoes DROP COLUMN orcamento_pagamento_no_link`);
    sql(`INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now()), ('e2', 'Outra (fictícia)', '45.723.174/0002-00', 'e2@ficticio.test', now())`);
    sql(`INSERT INTO configuracoes (id, empresa_id, os_exigir_foto) VALUES ('cfg1', 'e1', true), ('cfg2', 'e2', false)`);
    psql(["-f", ARQUIVO]);
    sql(`UPDATE configuracoes SET orcamento_pagamento_no_link = false WHERE id = 'cfg2'`);
    psql(["-f", ARQUIVO]);
  });
  afterAll(() => { sql(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`); });

  it("quem já existe começa ligado, o resto da linha não muda e rodar de novo não desfaz a escolha", () => {
    expect(sql(`SELECT id, orcamento_pagamento_no_link, os_exigir_foto FROM configuracoes ORDER BY id`).split("\n")).toEqual(["cfg1|t|t", "cfg2|f|f"]);
  });
  it("é o que o Prisma espera (migrate diff vazio)", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), ["migrate", "diff", "--from-url", urlDo, "--to-schema-datamodel", "prisma/schema.prisma", "--script"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
