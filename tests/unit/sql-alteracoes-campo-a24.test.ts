/**
 * SEGUNDA RODADA, ITEM 5 (A24/A30): o SQL de produção (prisma/sql/2027-04-24_alteracoes_campo_a24.sql) rodado de verdade
 * num PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem a coluna e a tabela novas), com linhas:
 *  - só aditivo (leitura do arquivo);
 *  - idempotente (roda duas vezes; o que o sistema gravou entre uma rodada e outra não é desfeito);
 *  - a empresa que já existe começa em CONFERENCIA; a que mudar continua como escolheu; nada mais muda na linha dela;
 *  - a tabela nova nasce vazia, com as 4 chaves (apagar o equipamento leva o registro; apagar a pessoa ou a OS só limpa a referência);
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-alteracoes-campo-a24
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-24_alteracoes_campo_a24.sql");
const SCHEMA = `teste_sql_a24_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL de produção A24: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, DROP, TRUNCATE, enum ou mudança de coluna existente", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    // (o "ON DELETE / ON UPDATE CASCADE | SET NULL" das chaves novas não é comando)
    const comandos = corpo.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL)/g, "");
    expect(comandos).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|RENAME|INSERT)\b/i);
  });
  it("uma coluna nova em configuracoes (IF NOT EXISTS) e a tabela, os índices e as chaves só na tabela nova", () => {
    expect(corpo).toContain(`ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_corrigir_equipamento" TEXT NOT NULL DEFAULT 'CONFERENCIA';`);
    expect(corpo.match(/ALTER TABLE "configuracoes"/g)).toHaveLength(1);
    expect(corpo).toMatch(/CREATE TABLE IF NOT EXISTS "equipamento_alteracoes_campo"/);
    for (const l of corpo.split("\n").filter((x) => /CREATE (UNIQUE )?INDEX/.test(x))) expect(l).toMatch(/IF NOT EXISTS .* ON "equipamento_alteracoes_campo"/);
    for (const l of corpo.split("\n").filter((x) => /ADD CONSTRAINT/.test(x))) expect(l).toMatch(/^\s*ALTER TABLE "equipamento_alteracoes_campo" ADD CONSTRAINT/);
  });
  it("o schema do Prisma aponta para as mesmas colunas", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/appCorrigirEquipamento\s+String\s+@default\("CONFERENCIA"\) @map\("app_corrigir_equipamento"\)/);
    expect(schema).toMatch(/@@map\("equipamento_alteracoes_campo"\)/);
  });
});

describe.skipIf(!URL)("SQL de produção A24: alterações em campo (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem o que este SQL cria
    sql(`
      DROP TABLE equipamento_alteracoes_campo;
      ALTER TABLE configuracoes DROP COLUMN app_corrigir_equipamento;
    `);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e2', 'Outra (fictícia)', '45.723.174/0002-00', 'e2@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id, app_cadastrar_equipamento, app_desvincular_equipamento) VALUES ('cfg1', 'e1', false, true), ('cfg2', 'e2', true, false);
      INSERT INTO usuarios (id, empresa_id, nome, email, senha, atualizado_em) VALUES ('u1', 'e1', 'Técnico (fictício)', 'u1@ficticio.test', 'x', now());
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, atualizado_em) VALUES ('c1', 'e1', 'Cliente (fictício)', '1', now());
      INSERT INTO unidades (id, empresa_id, cliente_id, nome, atualizado_em) VALUES ('un1', 'e1', 'c1', 'Matriz', now());
      INSERT INTO equipamentos (id, empresa_id, unidade_id, tipo, marca, modelo, atualizado_em) VALUES ('q1', 'e1', 'un1', 'AR_CONDICIONADO_SPLIT', 'LG', 'S4', now());
      INSERT INTO ordens_servico (id, empresa_id, numero, cliente_id, criado_por_id, descricao, atualizado_em) VALUES ('os1', 'e1', 'OS-0001', 'c1', 'u1', 'Preventiva', now());
    `);
    rodar();
    // entre uma rodada e outra a empresa mudou a configuração e o técnico corrigiu um dado
    sql(`
      UPDATE configuracoes SET app_corrigir_equipamento = 'SUGERE' WHERE id = 'cfg1';
      INSERT INTO equipamento_alteracoes_campo (id, empresa_id, equipamento_id, campo, valor_antes, valor_depois, por_id, ordem_servico_id)
        VALUES ('a1', 'e1', 'q1', 'modelo', 'S4', 'S4-NQ', 'u1', 'os1');
    `);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("a empresa que já existia começa em CONFERENCIA; o que ela tinha não muda; rodar de novo não volta a escolha", () => {
    expect(sql(`SELECT app_cadastrar_equipamento || ' ' || app_desvincular_equipamento || ' ' || app_corrigir_equipamento FROM configuracoes WHERE id = 'cfg2'`)).toBe("true false CONFERENCIA");
    expect(sql(`SELECT app_cadastrar_equipamento || ' ' || app_desvincular_equipamento || ' ' || app_corrigir_equipamento FROM configuracoes WHERE id = 'cfg1'`)).toBe("false true SUGERE");
    expect(sql(`SELECT column_default || ' ' || is_nullable FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'configuracoes' AND column_name = 'app_corrigir_equipamento'`)).toBe("'CONFERENCIA'::text NO");
  });
  it("o equipamento que já existia fica como estava", () => {
    expect(sql(`SELECT marca || ' ' || modelo || ' ' || tipo FROM equipamentos WHERE id = 'q1'`)).toBe("LG S4 AR_CONDICIONADO_SPLIT");
  });
  it("rodar de novo não desfaz o que foi gravado entre as rodadas; os padrões da linha nova", () => {
    expect(sql(`SELECT campo || ' ' || valor_antes || ' ' || valor_depois || ' ' || origem || ' ' || aplicada || ' ' || situacao FROM equipamento_alteracoes_campo WHERE id = 'a1'`))
      .toBe("modelo S4 S4-NQ CORRECAO true PENDENTE");
  });
  it("as 4 chaves: apagar a pessoa e a OS só limpa a referência; apagar o equipamento leva o registro junto", () => {
    expect(sql(`SELECT count(*) FROM pg_constraint WHERE conrelid = to_regclass('equipamento_alteracoes_campo') AND contype = 'f'`)).toBe("4");
    sql(`DELETE FROM ordens_servico WHERE id = 'os1'; DELETE FROM usuarios WHERE id = 'u1';`);
    expect(sql(`SELECT coalesce(por_id, '-') || ' ' || coalesce(ordem_servico_id, '-') FROM equipamento_alteracoes_campo WHERE id = 'a1'`)).toBe("- -");
    sql(`DELETE FROM equipamentos WHERE id = 'q1'`);
    expect(sql(`SELECT count(*) FROM equipamento_alteracoes_campo`)).toBe("0");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
