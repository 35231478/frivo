/**
 * ARQUIVOS FORA DO BANCO (Fase 1) — o SQL de produção (prisma/sql/2027-03-01_arquivos_fora_do_banco.sql) rodado de
 * verdade num PostgreSQL descartável que nasce com o schema do master (as duas tabelas COM dados): só acrescenta
 * colunas e índices, é idempotente, não muda nenhuma linha que já existe, aceita a linha nova com conteúdo vazio, e o
 * resultado é EXATAMENTE o que o Prisma espera (comparado com o schema.prisma aplicado por `prisma db push`).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-arquivos-fora-do-banco
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-01_arquivos_fora_do_banco.sql");
const SCHEMA = `teste_arq_${process.pid}`;
const PRISMA = `teste_arq_prisma_${process.pid}`;
const TABELAS = ["os_comentarios_fotos", "os_anexos"];

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const colunas = (schema: string, t: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' ORDER BY column_name`);
const indices = (schema: string, t: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' ORDER BY indexname`);
const chaves = (schema: string, t: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass ORDER BY conname`);
const push = (schemaArquivo: string, schema: string) => {
  const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
  execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", schemaArquivo], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
};
/** O schema.prisma de antes desta leva: o atual sem as 4 colunas novas (e sem os índices delas) */
function schemaDeAntes(): string {
  const atual = fs.readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
  const antes = atual.split("\n").filter((l) => !/@map\("(chave_arquivo|chave_miniatura|arquivo_pendente)"\)|^\s+sha256\s+String\?|@@index\(\[chaveArquivo\]\)/.test(l)).join("\n");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "schema-antes-"));
  const p = path.join(dir, "schema.prisma");
  fs.writeFileSync(p, antes);
  return p;
}

const ANTES: Record<string, string> = {};

describe.skipIf(!URL)("SQL de produção: arquivos fora do banco (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`]);
    push(schemaDeAntes(), SCHEMA);
    expect(colunas(SCHEMA, "os_anexos")).not.toMatch(/chave_arquivo/);
    // Linhas que já existem (como na produção): a foto e o anexo com o conteúdo no banco
    sql(`SET session_replication_role = replica;
      INSERT INTO "os_comentarios_fotos" ("id", "comentario_id", "empresa_id", "tipo", "tamanho", "conteudo", "miniatura") VALUES ('f1', 'c1', 'e1', 'image/jpeg', 3, 'data:image/jpeg;base64,AAA', 'data:image/jpeg;base64,MI');
      INSERT INTO "os_anexos" ("id", "ordem_servico_id", "nome", "tipo", "tamanho", "conteudo") VALUES ('a1', 'os1', 'laudo.pdf', 'application/pdf', 3, 'data:application/pdf;base64,AAA');`);
    for (const t of TABELAS) ANTES[t] = sql(`SELECT row_to_json(x)::text FROM "${t}" x ORDER BY id`);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª vez: idempotente
    push("prisma/schema.prisma", PRISMA);
  }, 240_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`]); });

  it("as duas tabelas ficam IDÊNTICAS às do Prisma: colunas, tipos, padrões, índices e chaves", () => {
    for (const t of TABELAS) {
      expect(colunas(SCHEMA, t), t).toBe(colunas(PRISMA, t));
      expect(indices(SCHEMA, t), t).toBe(indices(PRISMA, t));
      expect(chaves(SCHEMA, t), t).toBe(chaves(PRISMA, t));
      expect(colunas(SCHEMA, t)).toMatch(/chave_arquivo text YES -/);
      expect(colunas(SCHEMA, t)).toMatch(/arquivo_pendente boolean NO false/);
    }
  });

  it("nenhuma linha que já existia muda: o conteúdo segue no banco, as colunas novas nulas e não pendente", () => {
    for (const t of TABELAS) {
      const depois = JSON.parse(sql(`SELECT row_to_json(x)::text FROM "${t}" x ORDER BY id`));
      const { chave_arquivo, chave_miniatura, sha256, arquivo_pendente, ...resto } = depois;
      expect(resto).toEqual(JSON.parse(ANTES[t]));
      expect([chave_arquivo, chave_miniatura, sha256, arquivo_pendente]).toEqual([null, null, null, false]);
    }
  });

  it("a linha nova cabe com a chave e o conteúdo VAZIO (a regra NOT NULL de hoje nem muda)", () => {
    sql(`SET session_replication_role = replica;
      INSERT INTO "os_anexos" ("id", "ordem_servico_id", "nome", "tipo", "tamanho", "conteudo", "chave_arquivo", "sha256") VALUES ('a2', 'os1', 'b.pdf', 'application/pdf', 3, '', 'e1/os-anexo/2027/03/${"a".repeat(32)}.pdf', 'abc')`);
    expect(sql(`SELECT conteudo = '' FROM "os_anexos" WHERE id = 'a2'`)).toBe("t");
    expect(() => sql(`SET session_replication_role = replica; INSERT INTO "os_anexos" ("id", "ordem_servico_id", "nome", "tipo", "tamanho", "conteudo") VALUES ('a3', 'os1', 'c', 'x', 1, NULL)`)).toThrow();
  });

  it("o arquivo só acrescenta: nada de DROP, DELETE, UPDATE, NOT NULL novo sem padrão, nem perfil de acesso", () => {
    const corpo = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(corpo).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|RENAME|GRANT|REVOKE)\b/i);
    expect(corpo).not.toMatch(/ALTER COLUMN/i);
    for (const l of corpo.split("\n").filter((x) => /ADD COLUMN/.test(x))) {
      expect(l).toMatch(/IF NOT EXISTS/);
      if (/NOT NULL/.test(l)) expect(l).toMatch(/DEFAULT/);
    }
  });
});
