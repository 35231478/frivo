/**
 * O SQL das decisões de 22/12/2026 (apagar mensagem, corrigir a resposta do portal, trocar a decisão da comissão), rodado
 * três vezes num PostgreSQL descartável, por cima de um banco com dados: nada muda no que existe e o resultado é
 * exatamente o que o Prisma espera.
 *   PG_TESTE_URL=postgresql://... npx vitest run tests/unit/sql-decisoes-portal-chat-comissao
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-02_decisoes_portal_chat_comissao.sql");
const SCHEMA = `teste_decisoes_sql_${process.pid}`;
const PRISMA = `teste_decisoes_sql_prisma_${process.pid}`;
const T = "comissao_revisao_trocas";
const texto = fs.readFileSync(ARQUIVO, "utf8");

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const colunas = (schema: string, t: string, so = "true") => sql(`SELECT column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(datetime_precision::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' AND ${so} ORDER BY column_name`);
const indices = (schema: string) => sql(`SELECT indexdef FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${T}' ORDER BY indexname`).replaceAll(`${schema}.`, "");
const ligacoes = (schema: string) => sql(`SELECT conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = '"${schema}"."${T}"'::regclass ORDER BY conname`, schema).replaceAll(`${schema}.`, "");

it("só acrescenta: nenhum DROP, RENAME, DELETE, UPDATE de dado nem troca de tipo", () => {
  const comandos = texto.replace(/--.*$/gm, "").replace(/ON (DELETE|UPDATE) \w+/g, "");
  expect(comandos).not.toMatch(/\b(DROP|RENAME|DELETE|TRUNCATE|UPDATE|INSERT|ALTER COLUMN)\b/i);
});

describe.skipIf(!URL)("SQL das decisões (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `CREATE SCHEMA "${SCHEMA}"; CREATE SCHEMA "${PRISMA}";`], { stdio: "pipe" });
    sql(`CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY); INSERT INTO "empresas" VALUES ('e1');
      CREATE TABLE "comissao_revisoes" ("id" TEXT PRIMARY KEY, "situacao" TEXT NOT NULL); INSERT INTO "comissao_revisoes" VALUES ('r1', 'MANTER');
      CREATE TABLE "os_comentarios" ("id" TEXT PRIMARY KEY, "texto" TEXT NOT NULL); INSERT INTO "os_comentarios" VALUES ('m1', 'Oi');
      CREATE TABLE "os_comentarios_externos" ("id" TEXT PRIMARY KEY, "texto" TEXT NOT NULL); INSERT INTO "os_comentarios_externos" VALUES ('x1', 'Resposta');`);
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}` }, stdio: "pipe",
    });
  }, 240_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE;`, "-c", `DROP SCHEMA IF EXISTS "${PRISMA}" CASCADE;`], { stdio: "pipe" }); });

  it("roda três vezes, não toca no que existe e fica igual ao que o Prisma espera", () => {
    psql(["-f", ARQUIVO]);
    sql(`INSERT INTO "${T}" ("id", "empresa_id", "revisao_id", "de", "para", "motivo", "por_nome") VALUES ('t1', 'e1', 'r1', 'MANTER', 'ESTORNAR', 'Mesmo defeito', 'Ana')`);
    psql(["-f", ARQUIVO]); psql(["-f", ARQUIVO]);
    expect(sql(`SELECT "texto" || coalesce("apagada_em"::text, '/nulo') FROM "os_comentarios"`)).toBe("Oi/nulo");
    expect(sql(`SELECT "texto" || coalesce("editado_em"::text, '/nulo') FROM "os_comentarios_externos"`)).toBe("Resposta/nulo");
    expect(sql(`SELECT count(*) FROM "${T}"`)).toBe("1");
    expect(colunas(SCHEMA, T)).toBe(colunas(PRISMA, T));
    expect(indices(SCHEMA)).toBe(indices(PRISMA));
    expect(ligacoes(SCHEMA)).toBe(ligacoes(PRISMA));
    for (const [t, c] of [["os_comentarios", "apagada_em"], ["os_comentarios_externos", "editado_em"]]) {
      expect(colunas(SCHEMA, t, `column_name = '${c}'`)).toBe(colunas(PRISMA, t, `column_name = '${c}'`));
      expect(colunas(SCHEMA, t, `column_name = '${c}'`)).not.toBe("");
    }
    sql(`DELETE FROM "comissao_revisoes"`);
    expect(sql(`SELECT count(*) FROM "${T}"`)).toBe("0");
  });
});
