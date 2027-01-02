/**
 * A1 — câmera guiada com antes e depois automático: o SQL de produção (prisma/sql/2027-04-18_app_camera_antes_depois.sql)
 * rodado de verdade num PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem a coluna nova),
 * com linhas:
 *  - só aditivo: uma coluna nova em "atividade_equipamentos", vazia; nada mais muda (nem os tipos de OS, nem as fotos);
 *  - idempotente (roda duas vezes; o "Iniciar limpeza" gravado entre uma rodada e outra não é desfeito);
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/sql-app-camera-antes-depois
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-18_app_camera_antes_depois.sql");
const SCHEMA = `teste_sql_a1_camera_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL de produção A1: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, DROP, TRUNCATE, INSERT, enum ou mudança de coluna existente", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    expect(corpo).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|INSERT|CREATE TYPE|ALTER TYPE|ALTER COLUMN|RENAME)\b/i);
  });
  it("um comando só: a coluna nova, com IF NOT EXISTS, sem valor padrão (vazia = não tocado)", () => {
    const comandos = corpo.split(";").map((c) => c.replace(/\s+/g, " ").trim()).filter(Boolean);
    expect(comandos).toEqual([
      "BEGIN",
      `ALTER TABLE "atividade_equipamentos" ADD COLUMN IF NOT EXISTS "limpeza_iniciada_em" TIMESTAMP(3)`,
      "COMMIT",
    ]);
  });
  it("o schema do Prisma aponta para a mesma coluna (opcional)", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/limpezaIniciadaEm DateTime\? @map\("limpeza_iniciada_em"\)/);
  });
});

describe.skipIf(!URL)("SQL de produção A1: câmera antes e depois (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem a coluna nova
    sql(`ALTER TABLE atividade_equipamentos DROP COLUMN limpeza_iniciada_em;`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO usuarios (id, empresa_id, nome, email, senha, atualizado_em) VALUES ('u1', 'e1', 'Técnico (fictício)', 'u1@ficticio.test', 'x', now());
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, atualizado_em) VALUES ('c1', 'e1', 'Cliente (fictício)', '1', now());
      INSERT INTO unidades (id, empresa_id, cliente_id, nome, atualizado_em) VALUES ('un1', 'e1', 'c1', 'Matriz', now());
      INSERT INTO equipamentos (id, empresa_id, unidade_id, tipo, marca, modelo, atualizado_em) VALUES ('q1', 'e1', 'un1', 'AR_CONDICIONADO_SPLIT', 'LG', 'S4', now());
      INSERT INTO equipamentos (id, empresa_id, unidade_id, tipo, marca, modelo, atualizado_em) VALUES ('q2', 'e1', 'un1', 'AR_CONDICIONADO_SPLIT', 'LG', 'S4', now());
      INSERT INTO tipos_os (id, empresa_id, nome, etapas_equipamento) VALUES ('to1', 'e1', 'Higienização', 'ANTES_DEPOIS'), ('to2', 'e1', 'Vistoria', 'FOTOS');
      INSERT INTO ordens_servico (id, empresa_id, numero, cliente_id, criado_por_id, descricao, atualizado_em) VALUES ('os1', 'e1', 'OS-0001', 'c1', 'u1', 'Preventiva', now());
      INSERT INTO atividades_os (id, empresa_id, ordem_servico_id, titulo, atualizado_em) VALUES ('a1', 'e1', 'os1', 'Preventiva', now());
      INSERT INTO atividade_equipamentos (id, atividade_id, equipamento_id, feito, observacao) VALUES ('v1', 'a1', 'q1', true, 'Filtro sujo'), ('v2', 'a1', 'q2', false, null);
      INSERT INTO fotos_atendimento (id, empresa_id, atividade_id, equipamento_id, url, momento) VALUES ('f1', 'e1', 'a1', 'q1', 'x', 'ANTES'), ('f2', 'e1', 'a1', 'q1', 'y', 'DEPOIS');
    `);
    rodar();
    // entre uma rodada e outra o técnico tocou "Iniciar limpeza" no segundo equipamento
    sql(`UPDATE atividade_equipamentos SET limpeza_iniciada_em = '2027-04-18 13:05:00' WHERE id = 'v2';`);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("o vínculo que já existia fica sem 'Iniciar limpeza' e o resto dele como estava", () => {
    expect(sql(`SELECT coalesce(limpeza_iniciada_em::text, '-') || ' ' || feito || ' ' || observacao FROM atividade_equipamentos WHERE id = 'v1'`)).toBe("- true Filtro sujo");
    expect(sql(`SELECT data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-') FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'atividade_equipamentos' AND column_name = 'limpeza_iniciada_em'`))
      .toBe("timestamp without time zone YES -");
  });
  it("rodar de novo não desfaz o 'Iniciar limpeza' gravado entre as rodadas", () => {
    expect(sql(`SELECT limpeza_iniciada_em FROM atividade_equipamentos WHERE id = 'v2'`)).toBe("2027-04-18 13:05:00");
  });
  it("os tipos de OS e as fotos não mudam (o modo e o grupo já têm coluna)", () => {
    expect(sql(`SELECT string_agg(id || ':' || etapas_equipamento, ' ' ORDER BY id) FROM tipos_os`)).toBe("to1:ANTES_DEPOIS to2:FOTOS");
    expect(sql(`SELECT string_agg(id || ':' || momento, ' ' ORDER BY id) FROM fotos_atendimento`)).toBe("f1:ANTES f2:DEPOIS");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
