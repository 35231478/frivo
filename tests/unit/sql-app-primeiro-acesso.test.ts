/**
 * SEGUNDA RODADA DO APP, item 6 (A13): o SQL de produção (prisma/sql/2027-04-22_app_primeiro_acesso.sql) rodado de
 * verdade num PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem a coluna e a tabela
 * novas), com linhas:
 *  - idempotente (roda duas vezes; o que o sistema gravou entre uma rodada e outra não é desfeito);
 *  - a empresa que já existe fica com a coluna vazia (= o padrão de fábrica do código) e nada mais muda nela;
 *  - a tabela nova nasce vazia, com o client_id único por usuário e as chaves para empresa e usuário;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/postgres" npx vitest run tests/unit/sql-app-primeiro-acesso
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-22_app_primeiro_acesso.sql");
const SCHEMA = `teste_sql_a13_primeiro_acesso_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL de produção A13: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, DROP, TRUNCATE, INSERT, enum ou mudança de coluna existente", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    // (o "ON DELETE / ON UPDATE CASCADE" das chaves novas não é comando)
    const comandos = corpo.replace(/ON (DELETE|UPDATE) CASCADE/g, "");
    expect(comandos).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|INSERT|CREATE TYPE|ALTER TYPE|ALTER COLUMN|RENAME)\b/i);
  });
  it("a coluna nova (com IF NOT EXISTS, sem default: vazia = padrão de fábrica) e a tabela, os índices e as chaves só na tabela nova", () => {
    expect(corpo).toContain(`ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_primeiro_acesso" JSONB;`);
    expect(corpo.match(/ALTER TABLE "configuracoes"/g)).toHaveLength(1);
    expect(corpo).toMatch(/CREATE TABLE IF NOT EXISTS "app_primeiro_acesso_registros"/);
    const indices = corpo.split("\n").filter((x) => /CREATE (UNIQUE )?INDEX/.test(x));
    expect(indices).toHaveLength(2);
    for (const l of indices) expect(l).toMatch(/IF NOT EXISTS .* ON "app_primeiro_acesso_registros"/);
    const chaves = corpo.split("\n").filter((x) => /ADD CONSTRAINT/.test(x));
    expect(chaves).toHaveLength(2);
    for (const l of chaves) expect(l).toMatch(/^\s*ALTER TABLE "app_primeiro_acesso_registros" ADD CONSTRAINT/);
  });
  it("o schema do Prisma aponta para as mesmas colunas", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/appPrimeiroAcesso\s+Json\?\s+@map\("app_primeiro_acesso"\)/);
    expect(schema).toMatch(/@@map\("app_primeiro_acesso_registros"\)/);
    expect(schema).toMatch(/@@unique\(\[usuarioId, clientId\]\)/);
  });
});

describe.skipIf(!URL)("SQL de produção A13: primeiro acesso guiado (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem o que este SQL cria
    sql(`
      DROP TABLE app_primeiro_acesso_registros;
      ALTER TABLE configuracoes DROP COLUMN app_primeiro_acesso;
    `);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e2', 'Outra (fictícia)', '45.723.174/0002-00', 'e2@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id, app_lancar_despesas, app_push_regras) VALUES ('cfg1', 'e1', false, '{"ACEITE": "OBRIGATORIO"}'), ('cfg2', 'e2', true, NULL);
      INSERT INTO usuarios (id, empresa_id, nome, email, senha, atualizado_em) VALUES ('u1', 'e1', 'Técnico (fictício)', 'u1@ficticio.test', 'x', now());
      INSERT INTO usuarios (id, empresa_id, nome, email, senha, atualizado_em) VALUES ('u2', 'e2', 'Outro técnico (fictício)', 'u2@ficticio.test', 'x', now());
    `);
    rodar();
    // entre uma rodada e outra a empresa configurou o guia e o técnico deu ciência da LGPD
    sql(`
      UPDATE configuracoes SET app_primeiro_acesso = '{"ativo": false}' WHERE id = 'cfg2';
      INSERT INTO app_primeiro_acesso_registros (id, empresa_id, usuario_id, item, resultado, versao, texto, client_id)
        VALUES ('r1', 'e1', 'u1', 'LGPD', 'CIENTE', 'abc12345', 'Quem usa: Refrigeração Teste', 'c-1');
    `);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("a empresa que já existia fica com a coluna vazia (= padrão de fábrica) e o resto como estava", () => {
    expect(sql(`SELECT coalesce(app_primeiro_acesso::text, '-') || ' ' || app_lancar_despesas || ' ' || app_push_regras::text FROM configuracoes WHERE id = 'cfg1'`))
      .toBe(`- false {"ACEITE": "OBRIGATORIO"}`);
    expect(sql(`SELECT coalesce(column_default, '-') || ' ' || is_nullable || ' ' || data_type FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'configuracoes' AND column_name = 'app_primeiro_acesso'`))
      .toBe("- YES jsonb");
  });
  it("rodar de novo não desfaz o que foi gravado entre as rodadas", () => {
    expect(sql(`SELECT app_primeiro_acesso::text FROM configuracoes WHERE id = 'cfg2'`)).toBe(`{"ativo": false}`);
    expect(sql(`SELECT item || ' ' || resultado || ' ' || versao || ' ' || (criado_em IS NOT NULL) FROM app_primeiro_acesso_registros WHERE id = 'r1'`)).toBe("LGPD CIENTE abc12345 true");
  });
  it("o client_id é único por usuário (a fila reenviada não duplica); outro usuário pode repetir o mesmo", () => {
    expect(() => sql(`INSERT INTO app_primeiro_acesso_registros (id, empresa_id, usuario_id, item, resultado, client_id) VALUES ('r2', 'e1', 'u1', 'DADOS', 'CONFERIDO', 'c-1')`)).toThrow();
    sql(`INSERT INTO app_primeiro_acesso_registros (id, empresa_id, usuario_id, item, resultado, client_id) VALUES ('r3', 'e2', 'u2', 'DADOS', 'CONFERIDO', 'c-1')`);
    expect(sql(`SELECT count(*) FROM app_primeiro_acesso_registros`)).toBe("2");
  });
  it("a tabela nova tem as chaves: apagar o usuário (ou a empresa) leva os registros junto", () => {
    expect(sql(`SELECT count(*) FROM pg_constraint WHERE conrelid = to_regclass('app_primeiro_acesso_registros') AND contype = 'f'`)).toBe("2");
    sql(`DELETE FROM usuarios WHERE id = 'u1'`);
    expect(sql(`SELECT count(*) FROM app_primeiro_acesso_registros WHERE usuario_id = 'u1'`)).toBe("0");
    sql(`DELETE FROM empresas WHERE id = 'e2'`);
    expect(sql(`SELECT count(*) FROM app_primeiro_acesso_registros`)).toBe("0");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
