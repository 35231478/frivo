/**
 * Item 16 (2ª rodada do app) — fotos mínimas por equipamento: o SQL de produção rodado de verdade num PostgreSQL
 * descartável. Produção simulada = o schema de hoje SEM as duas colunas, com dados fictícios de duas empresas.
 *  - 2027-04-26_app_fotos_minimas.sql: só aditivo (ADD COLUMN IF NOT EXISTS), idempotente (roda 2×);
 *  - os tipos que já existem recebem o padrão de fábrica (1 e 1) pelo DEFAULT, sem UPDATE; a escolha gravada entre uma
 *    rodada e outra fica; tipo novo nasce com 1 e 1;
 *  - nada já gravado muda: a atividade concluída, as fotos e o histórico da OS ficam como estavam;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/postgres" npx vitest run tests/unit/sql-app-fotos-minimas --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-26_app_fotos_minimas.sql");
const SCHEMA = `teste_item16_fotos_sql_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const tipo = (id: string) => sql(`SELECT "fotos_antes_minimo" || '|' || "fotos_depois_minimo" FROM "tipos_os" WHERE "id" = '${id}'`);
const fonte = (arquivo: string) => readFileSync(arquivo, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

describe.skipIf(!URL)("SQL de produção do item 16: fotos mínimas por equipamento (PostgreSQL real)", () => {
  let depoisDaPrimeira = "";
  let antes = { atividades: "", fotos: "", historico: "" };
  const retrato = () => ({
    atividades: sql(`SELECT "id" || '|' || "status" || '|' || coalesce("tipo_os_id", '-') FROM "atividades_os" ORDER BY "id"`),
    fotos: sql(`SELECT "id" || '|' || coalesce("momento"::text, '-') FROM "fotos_atendimento" ORDER BY "id"`),
    historico: sql(`SELECT "id" || '|' || "acao" FROM "os_historico" ORDER BY "id"`),
  });
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // Produção HOJE: sem as duas colunas
    sql(`ALTER TABLE "tipos_os" DROP COLUMN "fotos_antes_minimo", DROP COLUMN "fotos_depois_minimo";`);
    sql(`INSERT INTO "empresas" ("id", "nome", "cnpj", "email", "atualizado_em") VALUES
      ('e1', 'Clima (fictícia)', '12.345.678/0001-90', 'e1@x.exemplo', now()), ('e2', 'Outra (fictícia)', '98.765.432/0001-10', 'e2@x.exemplo', now())`);
    // A OS concluída sem foto de antes (como no relatório que motivou o item): as chaves estrangeiras desligadas só para semear
    sql(`SET session_replication_role = replica;
      INSERT INTO "tipos_os" ("id", "empresa_id", "nome") VALUES ('tHig', 'e1', 'Higienização'), ('tVist', 'e1', 'Vistoria'), ('tOutra', 'e2', 'Preventiva');
      INSERT INTO "atividades_os" ("id", "empresa_id", "ordem_servico_id", "titulo", "atualizado_em", "status", "tipo_os_id")
        VALUES ('a1', 'e1', 'os1', 'Higienização', now(), 'CONCLUIDA', 'tHig'), ('a2', 'e1', 'os2', 'Higienização', now(), 'EM_ANDAMENTO', 'tHig');
      INSERT INTO "fotos_atendimento" ("id", "empresa_id", "atividade_id", "equipamento_id", "url", "momento") VALUES ('f1', 'e1', 'a1', 'eq1', 'x', 'DEPOIS');
      INSERT INTO "os_historico" ("id", "ordem_servico_id", "usuario_id", "acao") VALUES ('h1', 'os1', 'u1', 'Status da atividade alterado');`);
    antes = retrato();
    psql(["-f", ARQUIVO]);
    depoisDaPrimeira = ["tHig", "tVist", "tOutra"].map(tipo).join(",");
    // Entre uma rodada e outra, a empresa e2 zera (desliga) e a e1 aumenta o depois da Higienização: a 2ª rodada não desfaz
    sql(`UPDATE "tipos_os" SET "fotos_antes_minimo" = 0, "fotos_depois_minimo" = 0 WHERE "id" = 'tOutra'`);
    sql(`UPDATE "tipos_os" SET "fotos_depois_minimo" = 2 WHERE "id" = 'tHig'`);
    psql(["-f", ARQUIVO]); // 2ª vez: idempotente
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("os tipos que já existem recebem o padrão de fábrica (1 de antes e 1 de depois) pelo DEFAULT, nas duas empresas", () => {
    expect(depoisDaPrimeira).toBe("1|1,1|1,1|1");
  });

  it("rodar de novo não desfaz a escolha da empresa (zerar ou aumentar); tipo novo nasce com o padrão", () => {
    expect(tipo("tOutra")).toBe("0|0");
    expect(tipo("tHig")).toBe("1|2");
    expect(tipo("tVist")).toBe("1|1");
    sql(`INSERT INTO "tipos_os" ("id", "empresa_id", "nome") VALUES ('tNovo', 'e1', 'Instalação')`);
    expect(tipo("tNovo")).toBe("1|1");
  });

  it("nada já gravado muda: a atividade concluída, as fotos e o histórico ficam como estavam", () => {
    expect(retrato()).toEqual(antes);
    expect(antes.atividades).toBe("a1|CONCLUIDA|tHig\na2|EM_ANDAMENTO|tHig");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });

  it("é só aditivo (ADD COLUMN IF NOT EXISTS, numa transação, sem UPDATE/DELETE/INSERT/DROP)", () => {
    const f = fonte(ARQUIVO);
    expect(f).toMatch(/BEGIN;[\s\S]*COMMIT;/);
    expect(f).not.toMatch(/\bDROP\b|\bDELETE\b|\bTRUNCATE\b|\bUPDATE\b|\bINSERT\b|ALTER COLUMN|CREATE TYPE/i);
    const adds = f.match(/ADD COLUMN[^;]*;/g) ?? [];
    expect(adds).toHaveLength(2);
    for (const a of adds) expect(a).toMatch(/^ADD COLUMN IF NOT EXISTS "fotos_(antes|depois)_minimo" INTEGER NOT NULL DEFAULT 1;$/);
  });
});
