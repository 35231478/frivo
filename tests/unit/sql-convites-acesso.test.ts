/**
 * CONVITE DE ACESSO: o SQL de produção (prisma/sql/2027-04-05_convites_acesso.sql) rodado de verdade num PostgreSQL.
 * Produção simulada = o schema de hoje SEM a tabela, com empresa e usuários fictícios. O arquivo roda DUAS vezes e:
 *  - cria "convites_acesso" (vazia) com o índice único do hash do token e as chaves estrangeiras;
 *  - rodar de novo não apaga nem altera os convites gravados depois;
 *  - não mexe em nada que já existe (usuários e empresas iguais, byte a byte);
 *  - deixa o banco exatamente como o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-convites-acesso
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-05_convites_acesso.sql");
const SCHEMA = `teste_sql_convites_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);
const fotoUsuarios = () => sql(`SELECT string_agg(row_to_json(u)::text, '|' ORDER BY id) FROM usuarios u`);

describe.skipIf(!URL)("SQL de produção: convites de acesso — PostgreSQL real", () => {
  let antes = "";
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // Produção HOJE: sem a tabela
    sql(`DROP TABLE convites_acesso;`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO usuarios (id, empresa_id, nome, email, senha, role, atualizado_em, ultimo_acesso) VALUES
        ('uAdmin', 'e1', 'Ana', 'ana@ficticio.test', 'x', 'ADMIN', now(), now()),
        ('uTec', 'e1', 'Diego', 'diego@ficticio.test', 'y', 'TECNICO', now(), NULL);
    `);
    antes = fotoUsuarios();
    rodar();
    // Depois da 1ª rodada, um convite é enviado: a 2ª rodada não pode apagar nem mudar
    sql(`INSERT INTO convites_acesso (id, empresa_id, usuario_id, token_hash, enviado_por_id, expira_em) VALUES ('c1', 'e1', 'uTec', 'hash-ficticio', 'uAdmin', now() + interval '72 hours')`);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("cria a tabela e rodar de novo não mexe no convite gravado", () => {
    expect(sql(`SELECT id || ':' || email_enviado || ':' || coalesce(encerrado_motivo, '-') FROM convites_acesso`)).toBe("c1:false:-");
  });

  it("usuários e empresas existentes ficam exatamente iguais", () => {
    expect(fotoUsuarios()).toBe(antes);
    expect(sql(`SELECT count(*) FROM empresas`)).toBe("1");
  });

  it("o hash do token é único e as chaves estrangeiras valem (empresa/login apagados levam o convite; quem enviou vira nulo)", () => {
    expect(() => sql(`INSERT INTO convites_acesso (id, empresa_id, usuario_id, token_hash, expira_em) VALUES ('c2', 'e1', 'uTec', 'hash-ficticio', now())`)).toThrow();
    expect(() => sql(`INSERT INTO convites_acesso (id, empresa_id, usuario_id, token_hash, expira_em) VALUES ('c3', 'e1', 'naoexiste', 'h3', now())`)).toThrow();
    expect(sql(`SELECT string_agg(conname || ':' || confdeltype::text, ',' ORDER BY conname) FROM pg_constraint WHERE conrelid = to_regclass('convites_acesso') AND contype = 'f'`))
      .toBe("convites_acesso_empresa_id_fkey:c,convites_acesso_enviado_por_id_fkey:n,convites_acesso_usuario_id_fkey:c");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });

  it("o arquivo só cria: nada de apagar, atualizar ou alterar tabela existente", () => {
    // (o "ON DELETE/UPDATE" das chaves estrangeiras é regra da tabela nova, não comando)
    const comandos = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL)/g, "");
    expect(comandos).not.toMatch(/\bDROP\b|\bDELETE\b|\bTRUNCATE\b|\bUPDATE\b|\bINSERT\b/i);
    expect(comandos.match(/ALTER TABLE "([a-z_]+)"/g)?.every((l) => l.includes("convites_acesso"))).toBe(true);
    expect(comandos).toMatch(/CREATE TABLE IF NOT EXISTS "convites_acesso"/);
  });
});
