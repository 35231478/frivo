/**
 * SEGUNDA RODADA DO APP, item 8 (A16, tipo do equipamento com confirmação só na dúvida): o SQL de produção
 * (prisma/sql/2027-04-24_app_tipo_equipamento.sql) rodado de verdade num PostgreSQL descartável, a partir do banco
 * como ele está HOJE (o Prisma atual sem a coluna e a tabela novas), com linhas:
 *  - idempotente (roda duas vezes; o que o sistema gravou entre uma rodada e outra não é desfeito);
 *  - a empresa que já existe fica com as regras vazias (= o padrão de fábrica) e o resto da configuração dela como
 *    estava; os equipamentos que já existem não mudam e nada é copiado para a tabela nova (nasce vazia);
 *  - apagar a empresa apaga o que ela ensinou (CASCADE);
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio; colunas de SQL posteriores, se houver, ficam
 *    de fora pelo filtro DEPOIS).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/postgres" npx vitest run tests/unit/sql-app-tipo-equipamento
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-24_app_tipo_equipamento.sql");
const SCHEMA = `teste_sql_tipo_equip_${process.pid}`;
/** Colunas que SQLs posteriores a este acrescentarem nestas tabelas (o migrate diff as ignora). Hoje: nenhuma. */
const DEPOIS = null as RegExp | null;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL de produção do tipo do equipamento: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, INSERT, DROP, TRUNCATE, enum ou mudança de coluna existente", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    // (o "ON DELETE/UPDATE CASCADE" da chave estrangeira é regra da chave, não comando)
    const comandos = corpo.replace(/ON (DELETE|UPDATE) CASCADE/g, "");
    expect(comandos).not.toMatch(/\b(UPDATE|DELETE|INSERT|DROP|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|RENAME)\b/i);
    expect(corpo.match(/ON DELETE CASCADE ON UPDATE CASCADE/g)).toHaveLength(1);
  });
  it("a coluna nova com IF NOT EXISTS; a tabela e o índice com IF NOT EXISTS; a chave estrangeira só se ainda não existe", () => {
    expect(corpo).toContain(`ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_tipo_equipamento_regras" JSONB;`);
    expect(corpo.match(/ALTER TABLE "configuracoes"/g)).toHaveLength(1);
    expect(corpo).toContain(`CREATE TABLE IF NOT EXISTS "tipos_equipamento_modelo" (`);
    expect(corpo).toContain(`CREATE UNIQUE INDEX IF NOT EXISTS "tipos_equipamento_modelo_empresa_marca_modelo_key" ON "tipos_equipamento_modelo"("empresa_id", "marca_chave", "modelo_chave");`);
    expect(corpo).toMatch(/IF NOT EXISTS \(SELECT 1 FROM pg_constraint WHERE conname = 'tipos_equipamento_modelo_empresa_id_fkey'/);
    expect(corpo.match(/CREATE TABLE/g)).toHaveLength(1);
  });
  it("o schema do Prisma aponta para as mesmas colunas e a mesma tabela", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/appTipoEquipamentoRegras\s+Json\?\s+@map\("app_tipo_equipamento_regras"\)/);
    expect(schema).toMatch(/model TipoEquipamentoModelo \{[\s\S]*@@map\("tipos_equipamento_modelo"\)/);
    expect(schema).toMatch(/@@unique\(\[empresaId, marcaChave, modeloChave\], map: "tipos_equipamento_modelo_empresa_marca_modelo_key"\)/);
  });
});

describe.skipIf(!URL)("SQL de produção do tipo do equipamento (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem o que este SQL cria
    sql(`
      DROP TABLE tipos_equipamento_modelo;
      ALTER TABLE configuracoes DROP COLUMN app_tipo_equipamento_regras;
    `);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e2', 'Outra (fictícia)', '45.723.174/0002-00', 'e2@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id, app_cadastrar_equipamento) VALUES ('cfg1', 'e1', false), ('cfg2', 'e2', true);
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, atualizado_em) VALUES ('c1', 'e1', 'Cliente (fictício)', '1', now());
      INSERT INTO unidades (id, empresa_id, cliente_id, nome, atualizado_em) VALUES ('un1', 'e1', 'c1', 'Matriz', now());
      INSERT INTO equipamentos (id, empresa_id, unidade_id, tipo, marca, modelo, atualizado_em) VALUES ('eq1', 'e1', 'un1', 'AR_CONDICIONADO_SPLIT', 'LG', 'S4-W12JA3AA', now());
    `);
    rodar();
    // entre uma rodada e outra: a empresa mudou as regras e um técnico corrigiu um modelo
    sql(`
      UPDATE configuracoes SET app_tipo_equipamento_regras = '{"concordanciaMinimaPct": 60}' WHERE id = 'cfg1';
      INSERT INTO tipos_equipamento_modelo (id, empresa_id, marca_chave, modelo_chave, tipo, tipo_anterior, usuario_id, atualizado_em)
        VALUES ('tm1', 'e1', 'lg', 's4w12ja3aa', 'CASSETE', 'AR_CONDICIONADO_SPLIT', 'u1', now());
    `);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("a empresa que já existia fica com as regras vazias (= padrão de fábrica) e o resto como estava", () => {
    expect(sql(`SELECT coalesce(app_tipo_equipamento_regras::text, '-') || ' ' || app_cadastrar_equipamento FROM configuracoes WHERE id = 'cfg2'`)).toBe("- true");
    expect(sql(`SELECT coalesce(column_default, '-') || ' ' || is_nullable || ' ' || data_type FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'configuracoes' AND column_name = 'app_tipo_equipamento_regras'`)).toBe("- YES jsonb");
  });
  it("os equipamentos que já existiam não mudam e nada do histórico foi copiado (só a linha gravada depois)", () => {
    expect(sql(`SELECT tipo || ' ' || marca || ' ' || modelo FROM equipamentos WHERE id = 'eq1'`)).toBe("AR_CONDICIONADO_SPLIT LG S4-W12JA3AA");
    expect(sql(`SELECT count(*) FROM tipos_equipamento_modelo`)).toBe("1");
  });
  it("rodar de novo não desfaz o que foi gravado entre as rodadas", () => {
    expect(sql(`SELECT app_tipo_equipamento_regras->>'concordanciaMinimaPct' || ' ' || app_cadastrar_equipamento FROM configuracoes WHERE id = 'cfg1'`)).toBe("60 false");
    expect(sql(`SELECT tipo || ' ' || tipo_anterior || ' ' || origem || ' ' || marca_chave FROM tipos_equipamento_modelo WHERE id = 'tm1'`)).toBe("CASSETE AR_CONDICIONADO_SPLIT APP_CADASTRO lg");
  });
  it("um modelo por empresa (o índice único); apagar a empresa apaga o que ela ensinou", () => {
    expect(() => sql(`INSERT INTO tipos_equipamento_modelo (id, empresa_id, marca_chave, modelo_chave, tipo, atualizado_em) VALUES ('tm2', 'e1', 'lg', 's4w12ja3aa', 'PISO_TETO', now())`)).toThrow();
    sql(`INSERT INTO tipos_equipamento_modelo (id, empresa_id, marca_chave, modelo_chave, tipo, atualizado_em) VALUES ('tm3', 'e2', 'lg', 's4w12ja3aa', 'PISO_TETO', now())`);
    sql(`DELETE FROM configuracoes WHERE empresa_id = 'e2'; DELETE FROM empresas WHERE id = 'e2'`);
    expect(sql(`SELECT count(*) FROM tipos_equipamento_modelo WHERE empresa_id = 'e2'`)).toBe("0");
    expect(sql(`SELECT count(*) FROM tipos_equipamento_modelo WHERE empresa_id = 'e1'`)).toBe("1");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    const linhas = diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--") && !(DEPOIS && DEPOIS.test(l)));
    expect(linhas).toEqual([]);
  });
});
