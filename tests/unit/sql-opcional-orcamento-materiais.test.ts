/**
 * Anotações 01/12 (A) — o SQL OPCIONAL docs/sql-opcional/orcamento-mostrar-materiais-ligado.sql, rodado de verdade num
 * PostgreSQL descartável: aprovado pelo dono (03/12) só para UMA empresa. A prévia vem antes e só lê; a PRÉVIA 1 conta
 * as linhas que o UPDATE atinge; só a empresa aprovada muda; rodar de novo não muda nada. Dados fictícios.
 *   PG_TESTE_URL="postgresql://postgres:pg@localhost:5432/frivo_teste" npx vitest run tests/unit/sql-opcional-orcamento-materiais
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const OPCIONAL = path.join(RAIZ, "docs/sql-opcional/orcamento-mostrar-materiais-ligado.sql");
const SCHEMA = `teste_opcional_materiais_${process.pid}`;
// A única empresa que o SQL opcional pode tocar; "e2" e "e3" são outras, que ficam como estão
const ALVO = "cmpod9ukd0000txjc8guqpuuf";

function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const padroes = () => sql(`SELECT string_agg("empresa_id" || '=' || "orcamento_mostrar_materiais", ',' ORDER BY "empresa_id") FROM "configuracoes"`);
/** A PRÉVIA 1 (quantas linhas o UPDATE atinge), tirada do próprio arquivo */
const previa = () => {
  const fonte = fs.readFileSync(OPCIONAL, "utf8");
  const ini = fonte.indexOf("-- PRÉVIA 1");
  return sql(fonte.slice(ini, fonte.indexOf(";", ini) + 1)).split("|")[1];
};

describe.skipIf(!URL)("SQL opcional: 'Mostrar materiais ao cliente' ligado só na empresa aprovada (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    sql(`
      CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
      CREATE TABLE "configuracoes" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "orcamento_mostrar_materiais" BOOLEAN NOT NULL DEFAULT true);
      INSERT INTO "empresas" VALUES ('${ALVO}', 'Empresa aprovada (fictícia)'), ('e2', 'Outra desligada (fictícia)'), ('e3', 'Outra ligada (fictícia)');
      INSERT INTO "configuracoes" VALUES ('cf1', '${ALVO}', false), ('cf2', 'e2', false), ('cf3', 'e3', true);
    `);
  }, 60_000);
  afterAll(() => { if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("a prévia vem antes do BEGIN e só lê; a PRÉVIA 1 conta 1 linha (a da empresa aprovada)", () => {
    const texto = fs.readFileSync(OPCIONAL, "utf8");
    expect(texto.indexOf("PRÉVIA 1")).toBeLessThan(texto.indexOf("BEGIN;"));
    expect(texto.slice(0, texto.indexOf("BEGIN;")).split("\n").filter((l) => !l.trim().startsWith("--")).join("\n")).not.toMatch(/UPDATE |INSERT |DELETE /);
    expect(previa()).toBe("1");
  });

  it("só a empresa aprovada muda; a outra desligada fica desligada; rodar de novo não muda nada e a prévia zera", () => {
    psql(["-f", OPCIONAL]);
    expect(padroes()).toBe(`${ALVO}=true,e2=false,e3=true`);
    expect(previa()).toBe("0");
    psql(["-f", OPCIONAL]);
    expect(padroes()).toBe(`${ALVO}=true,e2=false,e3=true`);
  });

  it("todo comando (prévias e UPDATE) carrega o filtro da empresa; nada de INSERT/DELETE/DROP", () => {
    const fonte = fs.readFileSync(OPCIONAL, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    const comandos = fonte.split(";").map((c) => c.trim()).filter((c) => /^(SELECT|UPDATE)/.test(c));
    expect(comandos.length).toBe(3);
    for (const c of comandos) expect(c).toMatch(new RegExp(`"empresa_id" = '${ALVO}'`));
    expect(fonte).not.toMatch(/\b(INSERT|DELETE|DROP|TRUNCATE|ALTER)\b/i);
  });
});
