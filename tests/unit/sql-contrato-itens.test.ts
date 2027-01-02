/**
 * Contratos (itens, 15/12): o SQL de produção (prisma/sql/2027-06-03_contrato_itens.sql) rodado de verdade num
 * PostgreSQL descartável, a partir do banco como ele está HOJE (sem as colunas de desconto e sem a tabela de itens):
 *  - só aditivo (leitura do arquivo): nenhum UPDATE/DELETE/DROP; o único INSERT é o da tabela nova;
 *  - o valor atual de cada contrato vira UM item (serviço da nota, o texto de sempre, quantidade 1, o valor), sem mudar
 *    nada no contrato; contrato sem valor não ganha item;
 *  - idempotente: rodar de novo não duplica, e o contrato que ganhou itens entre as rodadas não ganha outro;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-contrato-itens
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-03_contrato_itens.sql");
const SCHEMA = `teste_sql_ct_itens_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL dos itens do contrato: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, DROP, TRUNCATE, enum novo ou mudança de coluna existente", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    const comandos = corpo.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL)/g, "").replace(/ON CONFLICT \("id"\) DO NOTHING/g, "");
    expect(comandos).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|RENAME)\b/i);
  });
  it("só colunas novas em contratos (IF NOT EXISTS); o INSERT só na tabela nova", () => {
    for (const l of corpo.split("\n").filter((x) => /ALTER TABLE "contratos"/.test(x))) expect(l).toMatch(/ADD COLUMN IF NOT EXISTS/);
    expect(corpo.match(/INSERT INTO "(\w+)"/g)).toEqual(['INSERT INTO "contrato_itens"']);
    expect(corpo).toMatch(/CREATE TABLE IF NOT EXISTS "contrato_itens"/);
  });
  it("o schema do Prisma aponta para as mesmas colunas", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/descontoTipo\s+TipoDesconto\?\s+@map\("desconto_tipo"\)/);
    expect(schema).toMatch(/@@map\("contrato_itens"\)/);
  });
});

describe.skipIf(!URL)("SQL dos itens do contrato (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem o que este SQL cria
    sql(`
      DROP TABLE contrato_itens;
      ALTER TABLE contratos DROP COLUMN desconto_tipo, DROP COLUMN desconto;
    `);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, atualizado_em) VALUES ('c1', 'e1', 'Cliente (fictício)', '1', now());
      INSERT INTO servicos (id, empresa_id, nome) VALUES ('s1', 'e1', 'Contrato PMOC');
      INSERT INTO contratos (id, empresa_id, cliente_id, numero, tipo, periodicidade, valor_mensal, servico_id, data_inicio, atualizado_em) VALUES
        ('ct1', 'e1', 'c1', 'CT-1', 'MANUTENCAO_PREVENTIVA', 'MENSAL', 2848.08, 's1', '2026-07-24', now()),
        ('ct2', 'e1', 'c1', 'CT-2', 'MANUTENCAO_PREVENTIVA', 'TRIMESTRAL', 900.00, NULL, '2026-01-01', now()),
        ('ct3', 'e1', 'c1', 'CT-3', 'MANUTENCAO_PREVENTIVA', 'MENSAL', NULL, NULL, '2026-01-01', now()),
        ('ct4', 'e1', 'c1', 'CT-4', 'MANUTENCAO_PREVENTIVA', 'MENSAL', 100.00, NULL, '2026-01-01', now());
    `);
    rodar();
    // entre uma rodada e outra o sistema regravou os itens do CT-4 (dois itens)
    sql(`
      DELETE FROM contrato_itens WHERE contrato_id = 'ct4';
      INSERT INTO contrato_itens (id, contrato_id, descricao, quantidade, valor_unitario, ordem) VALUES ('x1', 'ct4', 'Visita', 1, 60, 0), ('x2', 'ct4', 'Relatório', 1, 40, 1);
    `);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("o valor de cada contrato vira um item único, com o serviço da nota e o texto de sempre", () => {
    expect(sql(`SELECT id || '|' || coalesce(servico_id, '-') || '|' || descricao || '|' || quantidade || '|' || valor_unitario FROM contrato_itens WHERE contrato_id = 'ct1'`))
      .toBe("cti_ct1|s1|Contrato CT-1 — mensalidade|1.00|2848.08");
    expect(sql(`SELECT descricao || '|' || valor_unitario FROM contrato_itens WHERE contrato_id = 'ct2'`)).toBe("Contrato CT-2 — cobrança|900.00");
  });
  it("contrato sem valor não ganha item; o contrato não muda", () => {
    expect(sql(`SELECT count(*) FROM contrato_itens WHERE contrato_id = 'ct3'`)).toBe("0");
    expect(sql(`SELECT valor_mensal || '|' || servico_id || '|' || coalesce(desconto_tipo::text, '-') || '|' || coalesce(desconto::text, '-') FROM contratos WHERE id = 'ct1'`)).toBe("2848.08|s1|-|-");
  });
  it("rodar de novo não duplica nem mexe no que o sistema gravou entre as rodadas", () => {
    expect(sql(`SELECT count(*) FROM contrato_itens WHERE contrato_id = 'ct1'`)).toBe("1");
    expect(sql(`SELECT string_agg(id, ',' ORDER BY ordem) FROM contrato_itens WHERE contrato_id = 'ct4'`)).toBe("x1,x2");
  });
  it("apagar o serviço só limpa a referência; apagar o contrato leva os itens", () => {
    sql(`UPDATE contratos SET servico_id = NULL WHERE id = 'ct1'; DELETE FROM servicos WHERE id = 's1';`);
    expect(sql(`SELECT coalesce(servico_id, '-') FROM contrato_itens WHERE contrato_id = 'ct1'`)).toBe("-");
    sql(`DELETE FROM contratos WHERE id = 'ct2'`);
    expect(sql(`SELECT count(*) FROM contrato_itens WHERE contrato_id = 'ct2'`)).toBe("0");
  });
  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
