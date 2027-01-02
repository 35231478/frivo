/**
 * Nota fiscal da mensalidade — o SQL de produção (prisma/sql/2027-07-13_nota_da_mensalidade.sql) rodado de verdade num
 * PostgreSQL descartável, a partir do banco sem as 3 tabelas: só aditivo; idempotente; nasce desligada e sem nenhum valor
 * fiscal; o resultado é exatamente o que o Prisma espera. Pula a parte do banco sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-13_nota_da_mensalidade.sql");
const SCHEMA = `teste_sql_nota_mensalidade_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
const psql = (args: string[]) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL da nota da mensalidade: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("só cria tabela e índice, com IF NOT EXISTS; não toca em tabela existente nem grava valor", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    expect(corpo).not.toMatch(/\b(UPDATE(?! CASCADE)|DELETE(?! CASCADE)|DROP|TRUNCATE|RENAME|INSERT|ALTER)\b/i);
    const cria = corpo.split("\n").filter((l) => /^CREATE/.test(l));
    expect(cria).toHaveLength(7);
    for (const l of cria) expect(l).toMatch(/^CREATE (TABLE|INDEX|UNIQUE INDEX) IF NOT EXISTS "notas_frivo/);
    // Nenhuma coluna fiscal tem valor padrão
    for (const l of corpo.split("\n").filter((x) => /DECIMAL|servico_|codigo_|iss_retido|"regime"/.test(x))) expect(l).not.toMatch(/DEFAULT|NOT NULL/);
  });
});

describe.skipIf(!URL)("SQL da nota da mensalidade (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    sql(`DROP TABLE "notas_frivo", "notas_frivo_config", "notas_frivo_assinaturas"`);
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("roda 3 vezes; nasce sem linha, e a linha nova nasce desligada e em branco; o gravado não muda", () => {
    rodar();
    expect(sql(`SELECT count(*) FROM "notas_frivo_config"`)).toBe("0");
    sql(`INSERT INTO "notas_frivo_config" ("id","atualizado_em") VALUES (1, now())`);
    expect(sql(`SELECT ligada::text || ' ' || num_nonnulls(servico_nome, servico_codigo, codigo_nacional, regime, aliquota_iss, iss_retido, retencao_pis, retencao_ir) FROM "notas_frivo_config"`)).toBe("false 0");
    sql(`UPDATE "notas_frivo_config" SET "aliquota_iss" = 2.79`);
    rodar();
    rodar();
    expect(sql(`SELECT aliquota_iss FROM "notas_frivo_config"`)).toBe("2.7900");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
