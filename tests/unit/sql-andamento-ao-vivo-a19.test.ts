/**
 * SEGUNDA RODADA, ITEM 8 (A19): o SQL de produção (prisma/sql/2027-04-28_andamento_ao_vivo_a19.sql) rodado de verdade
 * num PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem a coluna nova), com linhas:
 *  - só aditivo (leitura do arquivo);
 *  - idempotente (roda duas vezes; a escolha gravada entre uma rodada e outra não é desfeita);
 *  - a empresa que já existe começa com o padrão (ligado); nada mais muda nas linhas que já existiam;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-andamento-ao-vivo-a19
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-28_andamento_ao_vivo_a19.sql");
const SCHEMA = `teste_sql_a19_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL de produção A19: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, DROP, TRUNCATE, INSERT, enum ou mudança de coluna existente", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    expect(corpo).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|RENAME|INSERT)\b/i);
  });
  it("exatamente a coluna nova (IF NOT EXISTS), ligada por padrão", () => {
    const comandos = corpo.split("\n").filter((l) => l.trim() && !/^(BEGIN|COMMIT);$/.test(l.trim()));
    expect(comandos).toEqual([
      `ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "os_andamento_ao_vivo" BOOLEAN NOT NULL DEFAULT true;`,
    ]);
  });
  it("o schema do Prisma aponta para a mesma coluna", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/osAndamentoAoVivo\s+Boolean @default\(true\) @map\("os_andamento_ao_vivo"\)/);
  });
});

describe.skipIf(!URL)("SQL de produção A19: andamento ao vivo (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem o que este SQL cria
    sql(`ALTER TABLE configuracoes DROP COLUMN os_andamento_ao_vivo;`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e2', 'Outra (fictícia)', '45.723.174/0002-00', 'e2@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id, os_exigir_foto) VALUES ('cfg1', 'e1', true), ('cfg2', 'e2', false);
    `);
    rodar();
    // entre uma rodada e outra a empresa e2 desligou a chave
    sql(`UPDATE configuracoes SET os_andamento_ao_vivo = false WHERE id = 'cfg2';`);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("a empresa que já existia começa ligada; o que ela tinha não muda; rodar de novo não volta a escolha", () => {
    expect(sql(`SELECT os_andamento_ao_vivo || ' ' || os_exigir_foto FROM configuracoes WHERE id = 'cfg1'`)).toBe("true true");
    expect(sql(`SELECT os_andamento_ao_vivo || ' ' || os_exigir_foto FROM configuracoes WHERE id = 'cfg2'`)).toBe("false false");
    expect(sql(`SELECT column_default || ' ' || is_nullable FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'configuracoes' AND column_name = 'os_andamento_ao_vivo'`)).toBe("true NO");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
