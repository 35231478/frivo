/**
 * SEGUNDA RODADA, ITEM 9 (métricas do app): o SQL de produção (prisma/sql/2027-04-29_metricas_app.sql) rodado de verdade
 * num PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem a coluna e a tabela novas):
 *  - só aditivo (leitura do arquivo);
 *  - idempotente (roda duas vezes; a escolha e a medição gravadas entre uma rodada e outra ficam);
 *  - a empresa que já existe começa com o padrão (ligado); nada mais muda nas linhas que já existiam;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-metricas-app
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-29_metricas_app.sql");
const SCHEMA = `teste_sql_metricas_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL de produção das métricas do app: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, DROP, TRUNCATE, INSERT, enum, FK ou mudança de coluna existente", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    expect(corpo).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|RENAME|INSERT|FOREIGN KEY|REFERENCES)\b/i);
  });
  it("só cria: a coluna, a tabela e os índices, todos com IF NOT EXISTS", () => {
    const comandos = corpo.split(";").map((c) => c.replace(/\s+/g, " ").trim()).filter((c) => c && !/^(BEGIN|COMMIT)$/.test(c));
    expect(comandos).toHaveLength(5);
    expect(comandos[0]).toBe(`ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_medir_uso" BOOLEAN NOT NULL DEFAULT true`);
    expect(comandos[1]).toMatch(/^CREATE TABLE IF NOT EXISTS "app_metricas" \(/);
    for (const c of comandos.slice(2)) expect(c).toMatch(/^CREATE (UNIQUE )?INDEX IF NOT EXISTS "app_metricas_/);
  });
  it("o schema do Prisma aponta para a mesma coluna e a mesma tabela", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/appMedirUso\s+Boolean @default\(true\) @map\("app_medir_uso"\)/);
    expect(schema).toMatch(/@@map\("app_metricas"\)/);
  });
});

describe.skipIf(!URL)("SQL de produção das métricas do app (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem o que este SQL cria
    sql(`ALTER TABLE configuracoes DROP COLUMN app_medir_uso; DROP TABLE app_metricas;`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e2', 'Outra (fictícia)', '45.723.174/0002-00', 'e2@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id, os_exigir_foto) VALUES ('cfg1', 'e1', true), ('cfg2', 'e2', false);
    `);
    rodar();
    // entre uma rodada e outra a empresa e2 desligou a medição e o app da e1 mandou uma medição
    sql(`UPDATE configuracoes SET app_medir_uso = false WHERE id = 'cfg2';`);
    sql(`INSERT INTO app_metricas (id, empresa_id, usuario_id, atividade_id, ordem_servico_id, client_id, tipo, toques, registrado_em)
         VALUES ('m1', 'e1', 'u1', 'a1', 'o1', 'c1', 'TOQUES', 7, now());`);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("a empresa que já existia começa ligada; o que ela tinha não muda; rodar de novo não volta a escolha", () => {
    expect(sql(`SELECT app_medir_uso || ' ' || os_exigir_foto FROM configuracoes WHERE id = 'cfg1'`)).toBe("true true");
    expect(sql(`SELECT app_medir_uso || ' ' || os_exigir_foto FROM configuracoes WHERE id = 'cfg2'`)).toBe("false false");
  });

  it("a medição gravada entre as rodadas fica, e o mesmo id do aparelho não entra duas vezes", () => {
    expect(sql(`SELECT tipo || ' ' || toques FROM app_metricas`)).toBe("TOQUES 7");
    expect(() => sql(`INSERT INTO app_metricas (id, empresa_id, usuario_id, atividade_id, ordem_servico_id, client_id, tipo, registrado_em)
                      VALUES ('m2', 'e1', 'u1', 'a1', 'o1', 'c1', 'TELA', now());`)).toThrow();
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
