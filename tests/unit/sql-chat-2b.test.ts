/**
 * CHAT-2B — o SQL de produção (prisma/sql/2027-03-05_chat_2b_setores.sql) rodado de verdade num PostgreSQL
 * descartável, a partir do banco como está hoje (com o SQL do PR A, sem as tabelas dos setores), com uma mensagem dentro:
 *  - idempotente (roda duas vezes);
 *  - as tabelas ficam EXATAMENTE como o Prisma espera: colunas, tipos, padrões, índices e chaves;
 *  - a mensagem que já existia fica como estava (principal, sem setor) e a chave estrangeira do setor vale;
 *  - nada de DROP/DELETE/UPDATE, nem mexer em coluna existente, nem em perfis de acesso.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-chat-2b
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-05_chat_2b_setores.sql");
const SCHEMA = `teste_sql_chat2b_${process.pid}`;
const PRISMA = `teste_sql_chat2b_prisma_${process.pid}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const colunas = (schema: string, t: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || is_nullable || ' ' || replace(coalesce(column_default, '-'), '${schema}.', '')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' ORDER BY column_name`);
const indices = (schema: string, t: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' ORDER BY indexname`);
const chaves = (schema: string, t: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass ORDER BY conname`);
const push = (schema: string) => execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
  cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}` }, stdio: "pipe",
});

describe.skipIf(!URL)("SQL de produção: CHAT-2B setores e transferência (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`]);
    push(PRISMA);
    // O banco de hoje: o Prisma sem as colunas e a tabela novas, com uma mensagem dentro
    push(SCHEMA);
    sql(`ALTER TABLE "os_comentarios" DROP CONSTRAINT "os_comentarios_setor_id_fkey";
      DROP TABLE "conversa_setor_atendentes"; DROP TABLE "conversa_transferencias"; DROP TABLE "conversa_setores";
      INSERT INTO "empresas" ("id", "nome", "cnpj", "email", "atualizado_em") VALUES ('e1', 'Empresa Exemplo', '12.345.678/0001-90', 'contato@exemplo.test', now());
      INSERT INTO "usuarios" ("id", "empresa_id", "nome", "email", "senha", "role", "atualizado_em") VALUES ('u1', 'e1', 'Ana Exemplo', 'ana@exemplo.test', 'x', 'ADMIN', now());
      INSERT INTO "os_comentarios" ("id", "client_id", "empresa_id", "usuario_id", "autor_nome", "origem", "texto") VALUES ('m1', 'k1', 'e1', 'u1', 'Ana Exemplo', 'ESCRITORIO', 'Mensagem de antes');`);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª vez: idempotente
  }, 240_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`]); });

  it("as tabelas ficam IDÊNTICAS às do Prisma: colunas, tipos, padrões, índices e chaves", () => {
    for (const t of ["os_comentarios", "conversa_setores", "conversa_setor_atendentes", "conversa_transferencias"]) {
      expect(colunas(SCHEMA, t)).toBe(colunas(PRISMA, t));
      expect(indices(SCHEMA, t)).toBe(indices(PRISMA, t));
      expect(chaves(SCHEMA, t)).toBe(chaves(PRISMA, t));
    }
  });

  it("a mensagem que já existia fica como estava; a chave estrangeira do setor recusa setor que não existe", () => {
    expect(sql(`SELECT texto || ' ' || canal || ' ' || coalesce(setor_id, 'NULO') FROM "os_comentarios" WHERE id = 'm1'`)).toBe("Mensagem de antes PRINCIPAL NULO");
    expect(() => sql(`UPDATE "os_comentarios" SET setor_id = 'inexistente' WHERE id = 'm1'`)).toThrow();
  });

  it("o arquivo só acrescenta: nada de DROP, DELETE, UPDATE, ALTER COLUMN nem perfis de acesso; as chaves só se não existem", () => {
    const comandos = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(comandos).not.toMatch(/^\s*(DROP|DELETE|UPDATE|TRUNCATE)\b/im);
    expect(comandos).not.toMatch(/\b(DROP (TABLE|COLUMN|INDEX)|DELETE FROM|UPDATE "|TRUNCATE|ALTER COLUMN)\b/i);
    expect(comandos).not.toMatch(/perfis_acesso|permissoes/i);
    expect(comandos.match(/CREATE TABLE IF NOT EXISTS/g)).toHaveLength(3);
    expect(comandos.match(/IF NOT EXISTS \(SELECT 1 FROM pg_constraint/g)).toHaveLength(5);
  });
});
