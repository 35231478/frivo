/**
 * Item 4 (2ª rodada do app) — acompanhante e orçamento automáticos no Concluir: o SQL de produção rodado de verdade num
 * PostgreSQL descartável. Produção simulada = o schema de hoje SEM as duas colunas, com dados fictícios de duas empresas.
 *  - 2027-04-19_app_acompanhante_orcamento_concluir.sql: só aditivo (ADD COLUMN IF NOT EXISTS), idempotente (roda 2×);
 *    os tipos que já existem recebem o padrão de fábrica pelo DEFAULT ('SUGERIDO' e true); a escolha gravada entre
 *    uma rodada e outra fica; nada já gravado na atividade muda (acompanhante e "Precisa de orçamento");
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/sql-app-acompanhante-orcamento-concluir --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-19_app_acompanhante_orcamento_concluir.sql");
const SCHEMA = `teste_item4_acomp_sql_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const tipo = (id: string) => sql(`SELECT "acompanhante_ao_concluir" || '|' || "orcamento_pela_situacao" FROM "tipos_os" WHERE "id" = '${id}'`);
const fonte = (arquivo: string) => readFileSync(arquivo, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

describe.skipIf(!URL)("SQL de produção do item 4: acompanhante e orçamento no Concluir (PostgreSQL real)", () => {
  let depoisDaPrimeira = "";
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // Produção HOJE: sem as duas colunas
    sql(`ALTER TABLE "tipos_os" DROP COLUMN "acompanhante_ao_concluir", DROP COLUMN "orcamento_pela_situacao";`);
    sql(`INSERT INTO "empresas" ("id", "nome", "cnpj", "email", "atualizado_em") VALUES
      ('e1', 'Clima (fictícia)', '12.345.678/0001-90', 'e1@x.exemplo', now()), ('e2', 'Outra (fictícia)', '98.765.432/0001-10', 'e2@x.exemplo', now())`);
    // A OS e a atividade com as chaves estrangeiras desligadas só para semear (o que importa aqui são as colunas)
    sql(`SET session_replication_role = replica;
      INSERT INTO "tipos_os" ("id", "empresa_id", "nome") VALUES ('tPrev', 'e1', 'Preventiva'), ('tVist', 'e1', 'Vistoria'), ('tOutra', 'e2', 'Corretiva');
      INSERT INTO "atividades_os" ("id", "empresa_id", "ordem_servico_id", "titulo", "atualizado_em", "acompanhante_nome", "acompanhante_funcao", "precisa_orcamento")
        VALUES ('a1', 'e1', 'os1', 'Preventiva', now(), 'Maria Souza', 'Zeladora', true), ('a2', 'e1', 'os2', 'Preventiva', now(), NULL, NULL, false);`);
    psql(["-f", ARQUIVO]);
    depoisDaPrimeira = ["tPrev", "tVist", "tOutra"].map(tipo).join(",");
    // Entre uma rodada e outra, a empresa e2 desliga as duas: a 2ª rodada não desfaz
    sql(`UPDATE "tipos_os" SET "acompanhante_ao_concluir" = 'NAO_USA', "orcamento_pela_situacao" = false WHERE "id" = 'tOutra'`);
    psql(["-f", ARQUIVO]); // 2ª vez: idempotente
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("os tipos que já existem recebem o padrão de fábrica pelo DEFAULT (Sugerido, orçamento pela situação ligado)", () => {
    expect(depoisDaPrimeira).toBe("SUGERIDO|true,SUGERIDO|true,SUGERIDO|true");
  });

  it("rodar de novo não desfaz a escolha da empresa; tipo novo nasce com o padrão", () => {
    expect(tipo("tOutra")).toBe("NAO_USA|false");
    expect(tipo("tPrev")).toBe("SUGERIDO|true");
    sql(`INSERT INTO "tipos_os" ("id", "empresa_id", "nome") VALUES ('tNovo', 'e1', 'Instalação')`);
    expect(tipo("tNovo")).toBe("SUGERIDO|true");
  });

  it("nada já gravado na atividade muda (acompanhante e Precisa de orçamento)", () => {
    expect(sql(`SELECT "id" || '|' || coalesce("acompanhante_nome", '-') || '|' || coalesce("acompanhante_funcao", '-') || '|' || "precisa_orcamento" FROM "atividades_os" ORDER BY "id"`))
      .toBe("a1|Maria Souza|Zeladora|true\na2|-|-|false");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });

  it("é só aditivo (ADD COLUMN IF NOT EXISTS, numa transação, sem UPDATE/DELETE/DROP)", () => {
    const f = fonte(ARQUIVO);
    expect(f).toMatch(/BEGIN;[\s\S]*COMMIT;/);
    expect(f).not.toMatch(/\bDROP\b|\bDELETE\b|\bTRUNCATE\b|\bUPDATE\b|\bINSERT\b|ALTER COLUMN|CREATE TYPE/i);
    const adds = f.match(/ADD COLUMN[^;]*;/g) ?? [];
    expect(adds).toHaveLength(2);
    for (const a of adds) expect(a).toMatch(/^ADD COLUMN IF NOT EXISTS "[a-z_]+" (TEXT NOT NULL DEFAULT 'SUGERIDO'|BOOLEAN NOT NULL DEFAULT true);$/);
  });
});
