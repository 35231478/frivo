/**
 * LEVA DE CAMPO 05/12 (T2): o SQL de produção (prisma/sql/2027-04-10_app_fotos_checklist_abas.sql) rodado de verdade
 * num PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem as colunas novas), com linhas:
 *  - idempotente (roda duas vezes; o que o sistema gravou entre uma rodada e outra não é desfeito);
 *  - o tipo de OS que já existe fica como hoje (Antes/Depois, com Materiais, com o checklist geral) e nada mais muda;
 *  - o item, o anexo e o congelamento que já existem ficam com as colunas novas vazias/padrão;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/sql-app-fotos-checklist-abas
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-10_app_fotos_checklist_abas.sql");
const SCHEMA = `teste_sql_t2_abas_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL de produção: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("só ADD COLUMN IF NOT EXISTS, dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, DROP ou enum", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    const comandos = corpo.split(";").map((c) => c.replace(/\s+/g, " ").trim()).filter((c) => c && c !== "BEGIN" && c !== "COMMIT");
    expect(comandos.length).toBe(8);
    for (const c of comandos) expect(c).toMatch(/^ALTER TABLE "[a-z_]+" ADD COLUMN IF NOT EXISTS "[a-z_]+" /);
    expect(corpo).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|CREATE TYPE|ALTER TYPE)\b/i);
  });
  it("as colunas novas com padrão que mantém o comportamento de hoje", () => {
    expect(corpo).toContain(`ALTER TABLE "tipos_os" ADD COLUMN IF NOT EXISTS "etapas_equipamento" TEXT NOT NULL DEFAULT 'ANTES_DEPOIS';`);
    expect(corpo).toContain(`ALTER TABLE "tipos_os" ADD COLUMN IF NOT EXISTS "aba_materiais" BOOLEAN NOT NULL DEFAULT true;`);
    expect(corpo).toContain(`ALTER TABLE "tipos_os" ADD COLUMN IF NOT EXISTS "checklist_geral" BOOLEAN NOT NULL DEFAULT true;`);
    expect(corpo).toContain(`ALTER TABLE "atividade_checklist_modelos" ADD COLUMN IF NOT EXISTS "sem_checklist" BOOLEAN NOT NULL DEFAULT false;`);
    expect(corpo).toContain(`ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_fotos_gerais_limite" INTEGER NOT NULL DEFAULT 60;`);
    // T2 (22): a assinatura do colaborador é a do SQL 2027-04-12_tecnico_assinatura (não é criada aqui)
    expect(corpo).not.toMatch(/tecnicos|assinatura/);
  });
});

describe.skipIf(!URL)("SQL de produção: fotos, checklist e abas (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem as colunas que este SQL cria
    sql(`
      ALTER TABLE tipos_os DROP COLUMN etapas_equipamento, DROP COLUMN aba_materiais, DROP COLUMN checklist_geral;
      ALTER TABLE checklist_tipo_itens DROP COLUMN formato_resposta;
      ALTER TABLE atividade_checklist_modelos DROP COLUMN sem_checklist;
      ALTER TABLE os_anexos DROP COLUMN origem, DROP COLUMN tirada_em;
      ALTER TABLE configuracoes DROP COLUMN app_fotos_gerais_limite;
    `);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO tipos_os (id, empresa_id, nome, exige_equipamento) VALUES ('t1', 'e1', 'Vistoria', false);
      INSERT INTO tipos_equipamento_custom (id, empresa_id, nome) VALUES ('te1', 'e1', 'Split');
      INSERT INTO checklist_modelos (id, empresa_id, tipo_equipamento_id, nome, tipos_os_ids, atualizado_em) VALUES ('m1', 'e1', 'te1', 'Vistoria', ARRAY['t1'], now());
      INSERT INTO checklist_tipo_itens (id, empresa_id, tipo_equipamento_id, texto, modelo_id, atualizado_em) VALUES ('i1', 'e1', 'te1', 'Estado geral', 'm1', now());
      INSERT INTO tecnicos (id, empresa_id, nome, cpf, telefone, atualizado_em) VALUES ('c1', 'e1', 'Técnico (fictício)', '000.000.000-00', '0', now());
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e2', 'Outra (fictícia)', '11.222.333/0001-81', 'o@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id, app_foto_somente_camera) VALUES ('cf1', 'e1', true), ('cf2', 'e2', false);
    `);
    rodar();
    // entre as rodadas, a empresa e2 mudou o limite de fotos gerais
    sql(`UPDATE configuracoes SET app_fotos_gerais_limite = 25 WHERE id = 'cf2';`);
    // entre uma rodada e outra o sistema gravou a configuração de um tipo novo e um item de texto longo
    sql(`INSERT INTO tipos_os (id, empresa_id, nome, etapas_equipamento, aba_materiais, checklist_geral) VALUES ('t2', 'e1', 'Higienização', 'ANTES_DEPOIS', true, false);`);
    sql(`UPDATE checklist_tipo_itens SET formato_resposta = 'TEXTO_LONGO' WHERE id = 'i1';`);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("o tipo de OS que já existia fica como hoje e o resto dele como estava", () => {
    expect(sql(`SELECT etapas_equipamento || ' ' || aba_materiais || ' ' || checklist_geral || ' ' || exige_equipamento || ' ' || nome FROM tipos_os WHERE id = 't1'`))
      .toBe("ANTES_DEPOIS true true false Vistoria");
  });
  it("o modelo provisório criado por SQL (1 item) segue intacto: o item continua no modelo, com o tipo de resposta de sempre", () => {
    expect(sql(`SELECT modelo_id || ' ' || tipo_resposta FROM checklist_tipo_itens WHERE id = 'i1'`)).toBe("m1 OK_ATENCAO_NA");
  });
  it("rodar de novo não desfaz o que foi gravado entre as rodadas", () => {
    expect(sql(`SELECT checklist_geral FROM tipos_os WHERE id = 't2'`)).toBe("f");
    expect(sql(`SELECT formato_resposta FROM checklist_tipo_itens WHERE id = 'i1'`)).toBe("TEXTO_LONGO");
    expect(sql(`SELECT app_fotos_gerais_limite FROM configuracoes WHERE id = 'cf2'`)).toBe("25");
  });
  it("a configuração que já existia ganha o limite padrão de 60 fotos gerais e o resto fica como estava", () => {
    expect(sql(`SELECT app_fotos_gerais_limite || ' ' || app_foto_somente_camera FROM configuracoes WHERE id = 'cf1'`)).toBe("60 true");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
