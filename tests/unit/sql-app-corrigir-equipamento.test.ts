/**
 * SEGUNDA RODADA DO APP, item 11 (A24, corrigir os dados do equipamento pela ficha): o SQL de produção
 * (prisma/sql/2027-04-25_app_corrigir_equipamento.sql) rodado de verdade num PostgreSQL descartável, a partir do banco
 * como ele está HOJE (o Prisma atual sem a coluna e a tabela novas), com linhas:
 *  - idempotente (roda duas vezes; o que o sistema gravou entre uma rodada e outra não é desfeito);
 *  - a empresa que já existe fica com 'SUGERIR' (o padrão de fábrica: nada muda no cadastro sem o escritório) e o
 *    resto da configuração dela como estava; os equipamentos que já existem não mudam e a tabela nova nasce vazia;
 *  - apagar o equipamento ou a empresa apaga as correções dele (CASCADE);
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio; colunas de SQL posteriores, se houver, ficam
 *    de fora pelo filtro DEPOIS).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/postgres" npx vitest run tests/unit/sql-app-corrigir-equipamento
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-25_app_corrigir_equipamento.sql");
const SCHEMA = `teste_sql_corrigir_equip_${process.pid}`;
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

describe("SQL de produção da correção do equipamento: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, INSERT, DROP, TRUNCATE, enum ou mudança de coluna existente", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    // (o "ON DELETE/UPDATE CASCADE" da chave estrangeira é regra da chave, não comando)
    const comandos = corpo.replace(/ON (DELETE|UPDATE) CASCADE/g, "");
    expect(comandos).not.toMatch(/\b(UPDATE|DELETE|INSERT|DROP|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|RENAME)\b/i);
    expect(corpo.match(/ON DELETE CASCADE ON UPDATE CASCADE/g)).toHaveLength(2);
  });
  it("a coluna nova com IF NOT EXISTS; a tabela e os índices com IF NOT EXISTS; as chaves estrangeiras só se ainda não existem", () => {
    expect(corpo).toContain(`ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_corrigir_equipamento" TEXT NOT NULL DEFAULT 'SUGERIR';`);
    expect(corpo.match(/ALTER TABLE "configuracoes"/g)).toHaveLength(1);
    expect(corpo).toContain(`CREATE TABLE IF NOT EXISTS "equipamento_correcoes" (`);
    expect(corpo.match(/CREATE (UNIQUE )?INDEX IF NOT EXISTS/g)).toHaveLength(3);
    expect(corpo).toMatch(/IF NOT EXISTS \(SELECT 1 FROM pg_constraint WHERE conname = 'equipamento_correcoes_empresa_id_fkey'/);
    expect(corpo).toMatch(/IF NOT EXISTS \(SELECT 1 FROM pg_constraint WHERE conname = 'equipamento_correcoes_equipamento_id_fkey'/);
    expect(corpo.match(/CREATE TABLE/g)).toHaveLength(1);
  });
  it("o schema do Prisma aponta para a mesma coluna e a mesma tabela", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/appCorrigirEquipamento\s+String\s+@default\("SUGERIR"\)\s+@map\("app_corrigir_equipamento"\)/);
    expect(schema).toMatch(/model EquipamentoCorrecao \{[\s\S]*@@map\("equipamento_correcoes"\)/);
  });
});

describe.skipIf(!URL)("SQL de produção da correção do equipamento (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem o que este SQL cria
    sql(`
      DROP TABLE equipamento_correcoes;
      ALTER TABLE configuracoes DROP COLUMN app_corrigir_equipamento;
    `);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e2', 'Outra (fictícia)', '45.723.174/0002-00', 'e2@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id, app_cadastrar_equipamento) VALUES ('cfg1', 'e1', false), ('cfg2', 'e2', true);
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, atualizado_em) VALUES ('c1', 'e1', 'Cliente (fictício)', '1', now());
      INSERT INTO unidades (id, empresa_id, cliente_id, nome, atualizado_em) VALUES ('un1', 'e1', 'c1', 'Matriz', now());
      INSERT INTO equipamentos (id, empresa_id, unidade_id, tipo, marca, modelo, localizacao, atualizado_em) VALUES ('eq1', 'e1', 'un1', 'AR_CONDICIONADO_SPLIT', 'LG', 'S4-W12JA3AA', 'Sala 1', now());
      INSERT INTO equipamentos (id, empresa_id, unidade_id, tipo, marca, modelo, atualizado_em) VALUES ('eq2', 'e1', 'un1', 'CASSETE', 'LG', 'X', now());
    `);
    rodar();
    // entre uma rodada e outra: a empresa escolheu o modo e um técnico corrigiu um equipamento
    sql(`
      UPDATE configuracoes SET app_corrigir_equipamento = 'CONFERENCIA' WHERE id = 'cfg1';
      INSERT INTO equipamento_correcoes (id, empresa_id, equipamento_id, client_id, modo, situacao, campos, fotos, usuario_id, feito_em)
        VALUES ('co1', 'e1', 'eq1', 'op-1', 'CONFERENCIA', 'A_CONFERIR', '[{"campo":"ambiente","antes":"Sala 1","depois":"Sala 2"}]', '{}', 'u1', now()),
               ('co2', 'e1', 'eq2', 'op-2', 'SUGESTAO', 'PENDENTE', '[]', '{}', 'u1', now());
    `);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("a empresa que já existia fica com 'SUGERIR' (o padrão de fábrica) e o resto como estava", () => {
    expect(sql(`SELECT app_corrigir_equipamento || ' ' || app_cadastrar_equipamento FROM configuracoes WHERE id = 'cfg2'`)).toBe("SUGERIR true");
    expect(sql(`SELECT column_default || ' ' || is_nullable || ' ' || data_type FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'configuracoes' AND column_name = 'app_corrigir_equipamento'`)).toBe("'SUGERIR'::text NO text");
  });
  it("os equipamentos que já existiam não mudam e nada foi copiado para a tabela nova (só as linhas gravadas depois)", () => {
    expect(sql(`SELECT tipo || ' ' || marca || ' ' || modelo || ' ' || localizacao FROM equipamentos WHERE id = 'eq1'`)).toBe("AR_CONDICIONADO_SPLIT LG S4-W12JA3AA Sala 1");
    expect(sql(`SELECT count(*) FROM equipamento_correcoes`)).toBe("2");
  });
  it("rodar de novo não desfaz o que foi gravado entre as rodadas", () => {
    expect(sql(`SELECT app_corrigir_equipamento || ' ' || app_cadastrar_equipamento FROM configuracoes WHERE id = 'cfg1'`)).toBe("CONFERENCIA false");
    expect(sql(`SELECT modo || ' ' || situacao || ' ' || (campos->0->>'depois') FROM equipamento_correcoes WHERE id = 'co1'`)).toBe("CONFERENCIA A_CONFERIR Sala 2");
  });
  it("uma correção por operação do aparelho (o índice único); apagar o equipamento ou a empresa apaga as correções", () => {
    expect(() => sql(`INSERT INTO equipamento_correcoes (id, empresa_id, equipamento_id, client_id, modo, situacao, campos, feito_em) VALUES ('co3', 'e1', 'eq1', 'op-1', 'SUGESTAO', 'PENDENTE', '[]', now())`)).toThrow();
    sql(`DELETE FROM equipamentos WHERE id = 'eq2'`);
    expect(sql(`SELECT string_agg(id, ',') FROM equipamento_correcoes`)).toBe("co1");
    sql(`DELETE FROM equipamentos WHERE empresa_id = 'e1'; DELETE FROM unidades WHERE empresa_id = 'e1'; DELETE FROM clientes WHERE empresa_id = 'e1'; DELETE FROM configuracoes WHERE empresa_id = 'e1'; DELETE FROM empresas WHERE id = 'e1'`);
    expect(sql(`SELECT count(*) FROM equipamento_correcoes`)).toBe("0");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", () => {
    const diff = execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    const linhas = diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--") && !(DEPOIS && DEPOIS.test(l)));
    expect(linhas).toEqual([]);
  });
});
