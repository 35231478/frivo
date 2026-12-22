/**
 * Assinatura do Frivo — o SQL de produção (prisma/sql/2027-07-01_assinatura_frivo_asaas.sql) rodado de verdade num
 * PostgreSQL: schema descartável com a tabela de empresas como está hoje, roda o arquivo DUAS vezes e confere as quatro
 * tabelas novas (colunas, padrões, únicos e chaves). Só aditivo: nenhuma tabela existente muda. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-07-01_assinatura_frivo_asaas.sql");
const SCHEMA = `teste_sql_assinatura_${process.pid}`;
const TABELAS = ["planos_frivo", "assinaturas_frivo", "cobrancas_frivo", "avisos_asaas"];

function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` },
    encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const colunas = (t: string) => sql(`SELECT string_agg(column_name, ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = '${t}'`);

describe("SQL da assinatura: só aditivo", () => {
  // "ON DELETE/UPDATE CASCADE" e "SET NULL" são regras das chaves novas, não comandos
  const texto = readFileSync(ARQUIVO, "utf8").replace(/--.*$/gm, "").replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL)/g, "");
  it("cria quatro tabelas e não toca em nada que existe", () => {
    expect(texto).toMatch(/^\s*BEGIN;/m);
    expect(texto).toMatch(/COMMIT;\s*$/);
    expect(texto).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|RENAME|INSERT)\b/i);
    expect([...texto.matchAll(/CREATE TABLE IF NOT EXISTS "(\w+)"/g)].map((m) => m[1])).toEqual(TABELAS);
    expect(new Set([...texto.matchAll(/ALTER TABLE "(\w+)"/g)].map((m) => m[1]))).toEqual(new Set(["assinaturas_frivo", "cobrancas_frivo"]));
  });
});

describe.skipIf(!URL)("SQL da assinatura (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`]);
    sql(`CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY); INSERT INTO "empresas" VALUES ('e1');`);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]);
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]); });

  it("as colunas e as chaves; rodar duas vezes não duplica", () => {
    expect(colunas("planos_frivo")).toBe("id,ordem,nome,valor_centavos,dias_teste,ativo,criado_em,atualizado_em");
    expect(colunas("assinaturas_frivo")).toBe("id,empresa_id,plano_id,situacao,teste_ate,forma_pagamento,valor_centavos,asaas_cliente_id,asaas_assinatura_id,assinando_em,primeiro_pagamento_em,criado_em,atualizado_em");
    expect(colunas("cobrancas_frivo")).toBe("id,assinatura_id,empresa_id,asaas_cobranca_id,valor_centavos,vencimento,situacao,forma,link_pagamento,paga_em,criado_em,atualizado_em");
    expect(colunas("avisos_asaas")).toBe("id,evento_id,tipo,asaas_cobranca_id,resultado,recebido_em,processado_em");
    expect(sql(`SELECT count(*) FROM pg_constraint WHERE connamespace = '${SCHEMA}'::regnamespace AND contype = 'f'`)).toBe("3");
  });

  it("padrões, os únicos (um plano por posição, uma assinatura por empresa, um evento uma vez) e a cascata", () => {
    sql(`INSERT INTO "planos_frivo" ("id","ordem","nome","atualizado_em") VALUES ('p1',1,'Essencial',now())`);
    expect(sql(`SELECT coalesce(valor_centavos::text,'nulo') || ',' || dias_teste || ',' || ativo FROM "planos_frivo"`)).toBe("nulo,0,true");
    expect(() => sql(`INSERT INTO "planos_frivo" ("id","ordem","nome","atualizado_em") VALUES ('p2',1,'Outro',now())`)).toThrow();
    sql(`INSERT INTO "assinaturas_frivo" ("id","empresa_id","plano_id","atualizado_em") VALUES ('a1','e1','p1',now())`);
    expect(sql(`SELECT situacao FROM "assinaturas_frivo"`)).toBe("TESTE");
    expect(() => sql(`INSERT INTO "assinaturas_frivo" ("id","empresa_id","atualizado_em") VALUES ('a2','e1',now())`)).toThrow();
    sql(`INSERT INTO "cobrancas_frivo" ("id","assinatura_id","empresa_id","asaas_cobranca_id","valor_centavos","vencimento","atualizado_em") VALUES ('c1','a1','e1','pay_1',14990,'2027-01-18',now())`);
    expect(sql(`SELECT situacao FROM "cobrancas_frivo"`)).toBe("PENDENTE");
    sql(`INSERT INTO "avisos_asaas" ("id","evento_id","tipo") VALUES ('v1','evt_1','PAYMENT_RECEIVED')`);
    expect(() => sql(`INSERT INTO "avisos_asaas" ("id","evento_id","tipo") VALUES ('v2','evt_1','PAYMENT_RECEIVED')`)).toThrow();
    // Apagar o plano não apaga a assinatura (fica sem plano)
    sql(`DELETE FROM "planos_frivo" WHERE id = 'p1'`);
    expect(sql(`SELECT coalesce(plano_id,'sem plano') FROM "assinaturas_frivo"`)).toBe("sem plano");
  });
});
