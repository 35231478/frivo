/**
 * LEVA DE CAMPO 05/12 (T5): o SQL de produção (prisma/sql/2027-04-16_app_desvincular_equipamento.sql) rodado de verdade
 * num PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem a coluna, a permissão e a tabela
 * novas), com linhas:
 *  - idempotente (roda duas vezes; o que o sistema gravou entre uma rodada e outra não é desfeito);
 *  - o vínculo que já existe fica sem "vinculado em campo" (previsto: o app não o desvincula) e nada mais muda nele;
 *  - a empresa que já existe começa com a permissão LIGADA; a que a empresa desligar continua desligada;
 *  - a tabela nova nasce vazia e com as chaves para empresa, OS, atividade e equipamento;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/sql-app-desvincular-equipamento
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-16_app_desvincular_equipamento.sql");
const SCHEMA = `teste_sql_t5_desvincular_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL de produção T5: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, DROP, TRUNCATE, enum ou mudança de coluna existente", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    // (o "ON DELETE / ON UPDATE CASCADE" das chaves novas não é comando)
    const comandos = corpo.replace(/ON (DELETE|UPDATE) CASCADE/g, "");
    expect(comandos).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|RENAME)\b/i);
  });
  it("as duas colunas novas (com IF NOT EXISTS) e a tabela, os índices e as chaves só na tabela nova", () => {
    expect(corpo).toContain(`ALTER TABLE "atividade_equipamentos" ADD COLUMN IF NOT EXISTS "vinculado_em_campo_por_id" TEXT;`);
    expect(corpo).toContain(`ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_desvincular_equipamento" BOOLEAN NOT NULL DEFAULT true;`);
    expect(corpo.match(/ALTER TABLE "(atividade_equipamentos|configuracoes)"/g)).toHaveLength(2);
    expect(corpo).toMatch(/CREATE TABLE IF NOT EXISTS "os_equipamentos_removidos"/);
    for (const l of corpo.split("\n").filter((x) => /CREATE (UNIQUE )?INDEX/.test(x))) expect(l).toMatch(/IF NOT EXISTS .* ON "os_equipamentos_removidos"/);
    for (const l of corpo.split("\n").filter((x) => /ADD CONSTRAINT/.test(x))) expect(l).toMatch(/^\s*ALTER TABLE "os_equipamentos_removidos" ADD CONSTRAINT/);
  });
  it("o schema do Prisma aponta para as mesmas colunas", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/appDesvincularEquipamento Boolean @default\(true\) @map\("app_desvincular_equipamento"\)/);
    expect(schema).toMatch(/vinculadoEmCampoPorId String\? @map\("vinculado_em_campo_por_id"\)/);
    expect(schema).toMatch(/@@map\("os_equipamentos_removidos"\)/);
  });
});

describe.skipIf(!URL)("SQL de produção T5: desvincular equipamento (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem o que este SQL cria
    sql(`
      DROP TABLE os_equipamentos_removidos;
      ALTER TABLE atividade_equipamentos DROP COLUMN vinculado_em_campo_por_id;
      ALTER TABLE configuracoes DROP COLUMN app_desvincular_equipamento;
    `);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e2', 'Outra (fictícia)', '45.723.174/0002-00', 'e2@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id, app_cadastrar_equipamento) VALUES ('cfg1', 'e1', false), ('cfg2', 'e2', true);
      INSERT INTO usuarios (id, empresa_id, nome, email, senha, atualizado_em) VALUES ('u1', 'e1', 'Escritório (fictício)', 'u1@ficticio.test', 'x', now());
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, atualizado_em) VALUES ('c1', 'e1', 'Cliente (fictício)', '1', now());
      INSERT INTO unidades (id, empresa_id, cliente_id, nome, atualizado_em) VALUES ('un1', 'e1', 'c1', 'Matriz', now());
      INSERT INTO equipamentos (id, empresa_id, unidade_id, tipo, marca, modelo, atualizado_em) VALUES ('q1', 'e1', 'un1', 'AR_CONDICIONADO_SPLIT', 'LG', 'S4', now());
      INSERT INTO ordens_servico (id, empresa_id, numero, cliente_id, criado_por_id, descricao, atualizado_em) VALUES ('os1', 'e1', 'OS-0001', 'c1', 'u1', 'Preventiva', now());
      INSERT INTO atividades_os (id, empresa_id, ordem_servico_id, titulo, atualizado_em) VALUES ('a1', 'e1', 'os1', 'Preventiva', now());
      INSERT INTO atividade_equipamentos (id, atividade_id, equipamento_id, feito, observacao) VALUES ('v1', 'a1', 'q1', true, 'Filtro sujo');
    `);
    rodar();
    // entre uma rodada e outra o sistema vinculou em campo, a empresa desligou a permissão e um equipamento foi removido
    sql(`
      INSERT INTO equipamentos (id, empresa_id, unidade_id, tipo, marca, modelo, atualizado_em) VALUES ('q2', 'e1', 'un1', 'AR_CONDICIONADO_SPLIT', 'LG', 'S4', now());
      INSERT INTO atividade_equipamentos (id, atividade_id, equipamento_id, vinculado_em_campo_por_id) VALUES ('v2', 'a1', 'q2', 'u1');
      UPDATE configuracoes SET app_desvincular_equipamento = false WHERE id = 'cfg1';
      INSERT INTO os_equipamentos_removidos (id, empresa_id, ordem_servico_id, atividade_id, equipamento_id, fotos, dados, removido_por_id)
        VALUES ('r1', 'e1', 'os1', 'a1', 'q2', 2, '{"respostas": []}', 'u1');
    `);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("o vínculo que já existia fica previsto (sem quem vinculou em campo) e o resto dele como estava", () => {
    expect(sql(`SELECT coalesce(vinculado_em_campo_por_id, '-') || ' ' || feito || ' ' || observacao FROM atividade_equipamentos WHERE id = 'v1'`)).toBe("- true Filtro sujo");
  });
  it("a empresa que já existia começa com a permissão LIGADA; o que ela tinha não muda; rodar de novo não religa", () => {
    expect(sql(`SELECT app_cadastrar_equipamento || ' ' || app_desvincular_equipamento FROM configuracoes WHERE id = 'cfg2'`)).toBe("true true");
    expect(sql(`SELECT app_cadastrar_equipamento || ' ' || app_desvincular_equipamento FROM configuracoes WHERE id = 'cfg1'`)).toBe("false false");
    expect(sql(`SELECT column_default || ' ' || is_nullable FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'configuracoes' AND column_name = 'app_desvincular_equipamento'`)).toBe("true NO");
  });
  it("rodar de novo não desfaz o que foi gravado entre as rodadas", () => {
    expect(sql(`SELECT vinculado_em_campo_por_id FROM atividade_equipamentos WHERE id = 'v2'`)).toBe("u1");
    expect(sql(`SELECT fotos || ' ' || respostas || ' ' || materiais || ' ' || canal || ' ' || (recuperado_em IS NULL) FROM os_equipamentos_removidos WHERE id = 'r1'`)).toBe("2 0 0 app true");
  });
  it("a tabela nova tem as chaves: apagar a atividade leva o registro junto", () => {
    expect(sql(`SELECT count(*) FROM pg_constraint WHERE conrelid = to_regclass('os_equipamentos_removidos') AND contype = 'f'`)).toBe("4");
    sql(`DELETE FROM atividades_os WHERE id = 'a1'`);
    expect(sql(`SELECT count(*) FROM os_equipamentos_removidos`)).toBe("0");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
