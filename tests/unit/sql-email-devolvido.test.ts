/**
 * O SQL de produção do e-mail devolvido (prisma/sql/2027-07-17_email_devolvido.sql) rodado de verdade num PostgreSQL
 * descartável, por cima do banco de hoje (o schema sem as duas colunas), com e-mails já registrados. Roda DUAS vezes: as
 * colunas nascem vazias, nenhum registro muda e o banco fica como o Prisma espera (migrate diff vazio).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-17_email_devolvido.sql");
const SCHEMA = `teste_sql_devolvido_${process.pid}`;
const urlDo = `${URL}${URL?.includes("?") ? "&" : "?"}schema=${SCHEMA}`;
const prismaCli = (args: string[]) => execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), args, { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
const psql = (args: string[]) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();
const sql = (q: string) => psql(["-c", q]);

it("o arquivo só acrescenta", () => {
  const comandos = readFileSync(ARQUIVO, "utf8").replace(/--.*$/gm, "").split(";").map((c) => c.trim()).filter(Boolean);
  expect(comandos).toHaveLength(3);
  for (const c of comandos) expect(c).toMatch(/^(ALTER TABLE "email_logs" ADD COLUMN IF NOT EXISTS|CREATE INDEX IF NOT EXISTS) /);
});

describe.skipIf(!URL)("SQL de produção: e-mail devolvido (PostgreSQL real)", () => {
  const antes = `SELECT md5(string_agg(id || para || assunto || status || coalesce(erro, '-') || enviado_em, '|' ORDER BY id)) FROM email_logs`;
  let marca = "";
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    prismaCli(["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"]);
    sql(`ALTER TABLE email_logs DROP COLUMN provedor_id, DROP COLUMN devolvido_em;`);
    sql(`INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO email_logs (id, empresa_id, para, assunto, status, erro) VALUES ('a', 'e1', 'a@x.test', 'Lembrete', 'ENVIADO', NULL), ('b', 'e1', 'b@x.test', 'Lembrete', 'ERRO', 'Endereço inválido');`);
    marca = sql(antes);
    psql(["-f", ARQUIVO]); psql(["-f", ARQUIVO]);
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("as colunas nascem vazias e nenhum registro muda", () => {
    expect(sql(antes)).toBe(marca);
    expect(sql(`SELECT count(*) FROM email_logs WHERE provedor_id IS NOT NULL OR devolvido_em IS NOT NULL`)).toBe("0");
  });
  it("o banco fica como o Prisma espera", async () => {
    expect(await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), ["migrate", "diff", "--from-url", urlDo, "--to-schema-datamodel", "prisma/schema.prisma", "--script"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo } })).toContain("This is an empty migration");
  });
});
