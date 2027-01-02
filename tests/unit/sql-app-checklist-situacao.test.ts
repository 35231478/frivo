/**
 * SEGUNDA RODADA DO APP, item 9 (A22+A33): o SQL de produção (prisma/sql/2027-04-25_app_checklist_situacao.sql) rodado
 * de verdade num PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem as três colunas
 * novas), com linhas:
 *  - idempotente (roda duas vezes; o que o sistema gravou entre uma rodada e outra não é desfeito);
 *  - a empresa que já existe fica com a regra vazia (= o padrão de fábrica do código) e nada mais muda nela;
 *  - o vínculo que já existe fica sem áudio, com a situação e o "O que precisa" como estavam;
 *  - a foto que já existe fica "não é do problema" (o DEFAULT), no mesmo grupo de antes;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/postgres" npx vitest run tests/unit/sql-app-checklist-situacao
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-25_app_checklist_situacao.sql");
const SCHEMA = `teste_sql_a22_situacao_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL de produção A22+A33: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, DROP, TRUNCATE, INSERT, enum ou mudança de coluna existente", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    expect(corpo).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|INSERT|CREATE TYPE|ALTER TYPE|ALTER COLUMN|RENAME|CREATE TABLE)\b/i);
  });
  it("só as três colunas novas, todas com IF NOT EXISTS (a regra e o áudio vazios; a foto do problema false)", () => {
    const comandos = corpo.split(";").map((c) => c.replace(/\s+/g, " ").trim()).filter(Boolean);
    expect(comandos).toEqual([
      "BEGIN",
      `ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_situacao_equipamento" JSONB`,
      `ALTER TABLE "atividade_equipamentos" ADD COLUMN IF NOT EXISTS "situacao_audio_url" TEXT`,
      `ALTER TABLE "fotos_atendimento" ADD COLUMN IF NOT EXISTS "problema" BOOLEAN NOT NULL DEFAULT false`,
      "COMMIT",
    ]);
  });
  it("o schema do Prisma aponta para as mesmas colunas", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/appSituacaoEquipamento\s+Json\?\s+@map\("app_situacao_equipamento"\)/);
    expect(schema).toMatch(/situacaoAudioUrl\s+String\?\s+@map\("situacao_audio_url"\) @db\.Text/);
    expect(schema).toMatch(/problema\s+Boolean\s+@default\(false\)/);
  });
});

describe.skipIf(!URL)("SQL de produção A22+A33: checklist e situação (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem as três colunas
    sql(`
      ALTER TABLE configuracoes DROP COLUMN app_situacao_equipamento;
      ALTER TABLE atividade_equipamentos DROP COLUMN situacao_audio_url;
      ALTER TABLE fotos_atendimento DROP COLUMN problema;
    `);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e2', 'Outra (fictícia)', '45.723.174/0002-00', 'e2@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id, app_lancar_despesas, app_push_regras) VALUES ('cfg1', 'e1', false, '{"ACEITE": "OBRIGATORIO"}'), ('cfg2', 'e2', true, NULL);
      INSERT INTO usuarios (id, empresa_id, nome, email, senha, atualizado_em) VALUES ('u1', 'e1', 'Técnico (fictício)', 'u1@ficticio.test', 'x', now());
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, atualizado_em) VALUES ('c1', 'e1', 'Cliente (fictício)', '1', now());
      INSERT INTO unidades (id, empresa_id, cliente_id, nome, atualizado_em) VALUES ('un1', 'e1', 'c1', 'Matriz', now());
      INSERT INTO equipamentos (id, empresa_id, unidade_id, tipo, marca, modelo, atualizado_em) VALUES ('q1', 'e1', 'un1', 'AR_CONDICIONADO_SPLIT', 'LG', 'S4', now());
      INSERT INTO equipamentos (id, empresa_id, unidade_id, tipo, marca, modelo, atualizado_em) VALUES ('q2', 'e1', 'un1', 'AR_CONDICIONADO_SPLIT', 'LG', 'S4', now());
      INSERT INTO ordens_servico (id, empresa_id, numero, cliente_id, criado_por_id, descricao, atualizado_em) VALUES ('os1', 'e1', 'OS-0001', 'c1', 'u1', 'Preventiva', now());
      INSERT INTO atividades_os (id, empresa_id, ordem_servico_id, titulo, atualizado_em) VALUES ('a1', 'e1', 'os1', 'Preventiva', now());
      INSERT INTO atividade_equipamentos (id, atividade_id, equipamento_id, feito, situacao, necessidade) VALUES ('v1', 'a1', 'q1', true, 'COM_RESTRICAO', 'Trocar o capacitor'), ('v2', 'a1', 'q2', false, null, null);
      INSERT INTO fotos_atendimento (id, empresa_id, atividade_id, equipamento_id, url, momento) VALUES ('f1', 'e1', 'a1', 'q1', 'x', 'ANTES'), ('f2', 'e1', 'a1', 'q1', 'y', null);
    `);
    rodar();
    // entre uma rodada e outra: a empresa 2 desligou a situação, o técnico gravou um áudio e tirou a foto do problema
    sql(`
      UPDATE configuracoes SET app_situacao_equipamento = '{"situacao": "DESLIGADA"}' WHERE id = 'cfg2';
      UPDATE atividade_equipamentos SET situacao = 'PARADO', situacao_audio_url = 'data:audio/webm;base64,AAAA' WHERE id = 'v2';
      INSERT INTO fotos_atendimento (id, empresa_id, atividade_id, equipamento_id, url, problema) VALUES ('f3', 'e1', 'a1', 'q2', 'z', true);
    `);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("a empresa que já existia fica com a regra vazia (= padrão de fábrica) e o resto como estava", () => {
    expect(sql(`SELECT coalesce(app_situacao_equipamento::text, '-') || ' ' || app_lancar_despesas || ' ' || app_push_regras::text FROM configuracoes WHERE id = 'cfg1'`))
      .toBe(`- false {"ACEITE": "OBRIGATORIO"}`);
    expect(sql(`SELECT coalesce(column_default, '-') || ' ' || is_nullable || ' ' || data_type FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'configuracoes' AND column_name = 'app_situacao_equipamento'`))
      .toBe("- YES jsonb");
  });
  it("o vínculo que já existia: sem áudio; a situação e o 'O que precisa' como estavam (nada reescrito)", () => {
    expect(sql(`SELECT coalesce(situacao_audio_url, '-') || ' ' || situacao || ' ' || necessidade || ' ' || feito FROM atividade_equipamentos WHERE id = 'v1'`))
      .toBe("- COM_RESTRICAO Trocar o capacitor true");
    expect(sql(`SELECT coalesce(column_default, '-') || ' ' || is_nullable || ' ' || data_type FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'atividade_equipamentos' AND column_name = 'situacao_audio_url'`))
      .toBe("- YES text");
  });
  it("as fotos que já existiam: não são do problema (o DEFAULT) e ficam no mesmo grupo", () => {
    expect(sql(`SELECT string_agg(id || ':' || coalesce(momento::text, '-') || ':' || problema, ' ' ORDER BY id) FROM fotos_atendimento WHERE id IN ('f1', 'f2')`))
      .toBe("f1:ANTES:false f2:-:false");
    expect(sql(`SELECT column_default || ' ' || is_nullable || ' ' || data_type FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'fotos_atendimento' AND column_name = 'problema'`))
      .toBe("false NO boolean");
  });
  it("rodar de novo não desfaz o que foi gravado entre as rodadas", () => {
    expect(sql(`SELECT app_situacao_equipamento::text FROM configuracoes WHERE id = 'cfg2'`)).toBe(`{"situacao": "DESLIGADA"}`);
    expect(sql(`SELECT situacao || ' ' || situacao_audio_url FROM atividade_equipamentos WHERE id = 'v2'`)).toBe("PARADO data:audio/webm;base64,AAAA");
    expect(sql(`SELECT problema::text FROM fotos_atendimento WHERE id = 'f3'`)).toBe("true");
    expect(sql(`SELECT count(*) FROM fotos_atendimento`)).toBe("3");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
