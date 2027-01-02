/**
 * SEGUNDA RODADA, item 4 (A26): o SQL de produção (prisma/sql/2027-04-23_continuidade_a26.sql) rodado de verdade num
 * PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem as colunas novas), com linhas:
 *  - idempotente (roda duas vezes; o que o sistema gravou entre uma rodada e outra não é desfeito);
 *  - as atividades, os vínculos e as empresas que já existem ficam como estavam: sem recado, sem ligação, sem refazer,
 *    e a conversa da OS ligada com 30 dias (o padrão de fábrica);
 *  - apagar a atividade anterior só esvazia a ligação;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-continuidade-a26
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-23_continuidade_a26.sql");
const SCHEMA = `teste_sql_a26_continuidade_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL de produção A26: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, DROP, TRUNCATE, INSERT, enum ou mudança de coluna existente", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    // (o "ON DELETE SET NULL / ON UPDATE CASCADE" da chave nova não é comando)
    const comandos = corpo.replace(/ON DELETE SET NULL/g, "").replace(/ON UPDATE CASCADE/g, "");
    expect(comandos).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|INSERT|CREATE TYPE|ALTER TYPE|ALTER COLUMN|RENAME)\b/i);
  });
  it("só colunas novas (IF NOT EXISTS), o índice e a chave da ligação", () => {
    const colunas = corpo.split("\n").filter((x) => /ADD COLUMN/.test(x));
    expect(colunas).toHaveLength(7);
    for (const l of colunas) expect(l).toMatch(/ADD COLUMN IF NOT EXISTS/);
    expect(corpo).toContain(`ALTER TABLE "atividade_equipamentos" ADD COLUMN IF NOT EXISTS "refazer" BOOLEAN NOT NULL DEFAULT false;`);
    expect(corpo).toContain(`ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "conversa_os_ativa" BOOLEAN NOT NULL DEFAULT true;`);
    expect(corpo).toContain(`ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "conversa_os_dias_leitura" INTEGER NOT NULL DEFAULT 30;`);
    expect(corpo.split("\n").filter((x) => /CREATE (UNIQUE )?INDEX/.test(x))).toEqual([`CREATE INDEX IF NOT EXISTS "atividades_os_atividade_anterior_id_idx" ON "atividades_os" ("atividade_anterior_id");`]);
    expect(corpo.split("\n").filter((x) => /ADD CONSTRAINT/.test(x))).toHaveLength(1);
  });
  it("o schema do Prisma aponta para as mesmas colunas", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/conversaOsAtiva\s+Boolean\s+@default\(true\)\s+@map\("conversa_os_ativa"\)/);
    expect(schema).toMatch(/conversaOsDiasLeitura\s+Int\s+@default\(30\)\s+@map\("conversa_os_dias_leitura"\)/);
    expect(schema).toMatch(/recadoProxima\s+String\?\s+@map\("recado_proxima"\)/);
    expect(schema).toMatch(/atividadeAnteriorId\s+String\?\s+@map\("atividade_anterior_id"\)/);
    expect(schema).toMatch(/refazer\s+Boolean\s+@default\(false\)/);
  });
});

describe.skipIf(!URL)("SQL de produção A26: continuidade entre equipes (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem o que este SQL cria
    sql(`
      ALTER TABLE atividades_os DROP COLUMN recado_proxima, DROP COLUMN recado_proxima_por_id, DROP COLUMN recado_proxima_em, DROP COLUMN atividade_anterior_id;
      ALTER TABLE atividade_equipamentos DROP COLUMN refazer;
      ALTER TABLE configuracoes DROP COLUMN conversa_os_ativa, DROP COLUMN conversa_os_dias_leitura;
    `);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id, app_lancar_despesas) VALUES ('cfg1', 'e1', false);
      INSERT INTO usuarios (id, empresa_id, nome, email, senha, atualizado_em) VALUES ('u1', 'e1', 'Escritório (fictício)', 'u1@ficticio.test', 'x', now());
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, atualizado_em) VALUES ('c1', 'e1', 'Cliente (fictício)', '1', now());
      INSERT INTO unidades (id, empresa_id, cliente_id, nome, atualizado_em) VALUES ('un1', 'e1', 'c1', 'Loja', now());
      INSERT INTO equipamentos (id, empresa_id, unidade_id, tipo, marca, modelo, nome, atualizado_em) VALUES ('eq1', 'e1', 'un1', 'AR_CONDICIONADO_SPLIT', 'M', 'X', 'Split', now());
      INSERT INTO ordens_servico (id, empresa_id, numero, cliente_id, criado_por_id, descricao, atualizado_em) VALUES ('os1', 'e1', 'OS-1', 'c1', 'u1', 'Manutenção', now());
      INSERT INTO atividades_os (id, empresa_id, ordem_servico_id, titulo, resumo, atualizado_em) VALUES ('a1', 'e1', 'os1', 'Preventiva', 'Feito', now()), ('a2', 'e1', 'os1', 'Retorno', NULL, now());
      INSERT INTO atividade_equipamentos (id, atividade_id, equipamento_id, feito) VALUES ('v1', 'a1', 'eq1', true);
    `);
    rodar();
    // entre uma rodada e outra: um recado, a ligação, um refazer e a empresa mudou a configuração
    sql(`
      UPDATE atividades_os SET recado_proxima = 'Levar escada', recado_proxima_por_id = 'u1', recado_proxima_em = now() WHERE id = 'a1';
      UPDATE atividades_os SET atividade_anterior_id = 'a1' WHERE id = 'a2';
      INSERT INTO atividade_equipamentos (id, atividade_id, equipamento_id, feito, refazer) VALUES ('v2', 'a2', 'eq1', false, true);
      UPDATE configuracoes SET conversa_os_ativa = false, conversa_os_dias_leitura = 7 WHERE id = 'cfg1';
    `);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("o que já existia ganha as colunas com o padrão: o vínculo sem refazer e a configuração com o resto como estava", () => {
    expect(sql(`SELECT refazer || ' ' || feito FROM atividade_equipamentos WHERE id = 'v1'`)).toBe("false true");
    expect(sql(`SELECT app_lancar_despesas::text FROM configuracoes WHERE id = 'cfg1'`)).toBe("false");
    expect(sql(`SELECT titulo || ' ' || resumo FROM atividades_os WHERE id = 'a1'`)).toBe("Preventiva Feito");
  });
  it("rodar de novo não desfaz o que foi gravado entre as rodadas", () => {
    expect(sql(`SELECT recado_proxima || ' ' || recado_proxima_por_id || ' ' || (recado_proxima_em IS NOT NULL) FROM atividades_os WHERE id = 'a1'`)).toBe("Levar escada u1 true");
    expect(sql(`SELECT atividade_anterior_id FROM atividades_os WHERE id = 'a2'`)).toBe("a1");
    expect(sql(`SELECT refazer::text FROM atividade_equipamentos WHERE id = 'v2'`)).toBe("true");
    expect(sql(`SELECT conversa_os_ativa || ' ' || conversa_os_dias_leitura FROM configuracoes WHERE id = 'cfg1'`)).toBe("false 7");
  });
  it("a empresa nova nasce com a conversa da OS ligada e 30 dias", () => {
    sql(`INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e2', 'Outra (fictícia)', '45.723.174/0002-00', 'e2@ficticio.test', now());
         INSERT INTO configuracoes (id, empresa_id) VALUES ('cfg2', 'e2');`);
    expect(sql(`SELECT conversa_os_ativa || ' ' || conversa_os_dias_leitura FROM configuracoes WHERE id = 'cfg2'`)).toBe("true 30");
  });
  it("apagar a atividade anterior só esvazia a ligação", () => {
    sql(`DELETE FROM atividade_equipamentos WHERE atividade_id = 'a1'; DELETE FROM atividades_os WHERE id = 'a1'`);
    expect(sql(`SELECT coalesce(atividade_anterior_id, '-') FROM atividades_os WHERE id = 'a2'`)).toBe("-");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
