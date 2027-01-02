/**
 * PORTAL – RODADA 3 (PR 3): o SQL de produção (prisma/sql/2027-04-09_preventiva_tolerancia.sql) rodado de verdade num
 * PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem a coluna nova), com linhas dentro:
 *  - idempotente (roda duas vezes; o que o sistema gravou entre uma rodada e outra não é desfeito);
 *  - a configuração que já existe fica com 0 (só dentro do mês de competência) e nada mais muda nela;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-preventiva-tolerancia
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-09_preventiva_tolerancia.sql");
const SCHEMA = `teste_sql_r3_tol_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL de produção: só aditivo (leitura do arquivo)", () => {
  it("só ADD COLUMN IF NOT EXISTS, com padrão; nenhum UPDATE, DELETE, DROP ou enum", () => {
    const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(corpo).toMatch(/ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "preventiva_tolerancia_dias" INTEGER NOT NULL DEFAULT 0;/);
    expect(corpo).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|CREATE TYPE)\b/i);
  });
});

describe.skipIf(!URL)("SQL de produção: tolerância da preventiva (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem a coluna que este SQL cria
    sql(`ALTER TABLE configuracoes DROP COLUMN preventiva_tolerancia_dias;`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now()),
        ('e2', 'Outra (fictícia)', '98.765.432/0001-10', 'o@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id, portal_aceite_obrigatorio) VALUES ('cf1', 'e1', true);
    `);
    rodar();
    // entre uma rodada e outra o sistema gravou a tolerância de outra empresa
    sql(`INSERT INTO configuracoes (id, empresa_id, preventiva_tolerancia_dias) VALUES ('cf2', 'e2', 10);`);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("a configuração que já existia fica com 0 e o resto dela como estava; rodar de novo não desfaz o que foi gravado", () => {
    expect(sql(`SELECT preventiva_tolerancia_dias || ' ' || portal_aceite_obrigatorio FROM configuracoes WHERE id = 'cf1'`)).toBe("0 true");
    expect(sql(`SELECT preventiva_tolerancia_dias FROM configuracoes WHERE id = 'cf2'`)).toBe("10");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
