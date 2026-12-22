/**
 * Assinatura do Frivo — o SQL de produção (prisma/sql/2027-07-01_assinatura_frivo_asaas.sql) rodado de verdade num
 * PostgreSQL: schema descartável com a tabela de empresas como está hoje, roda o arquivo DUAS vezes e confere as sete
 * tabelas novas (planos, assinaturas, faturas, avisos do Asaas, cupons, usos dos cupons e histórico) (colunas, padrões, únicos e chaves) e os valores iniciais dos 2 planos (aprovados pelo Edione), que só
 * entram onde a posição está vazia: rodar de novo não sobrescreve o que o painel mudou. Só aditivo: nenhuma tabela
 * existente muda. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-07-01_assinatura_frivo_asaas.sql");
const SCHEMA = `teste_sql_assinatura_${process.pid}`;
const TABELAS = ["planos_frivo", "assinaturas_frivo", "cobrancas_frivo", "avisos_asaas", "cupons_frivo", "cupons_frivo_usos", "assinaturas_frivo_eventos"];

function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` },
    encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const colunas = (t: string) => sql(`SELECT string_agg(column_name, ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = '${t}'`);

describe("SQL da assinatura: só aditivo", () => {
  // "ON DELETE/UPDATE CASCADE", "SET NULL" e "RESTRICT" são regras das chaves novas, não comandos
  const texto = readFileSync(ARQUIVO, "utf8").replace(/--.*$/gm, "").replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL|RESTRICT)/g, "");
  it("cria sete tabelas e não toca em nada que existe", () => {
    expect(texto).toMatch(/^\s*BEGIN;/m);
    expect(texto).toMatch(/COMMIT;\s*$/);
    expect(texto).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|RENAME)\b/i);
    // O único INSERT: os planos iniciais, na tabela nova, sem sobrescrever (ON CONFLICT DO NOTHING). Nenhum cupom:
    // o FUNDADOR é só exemplo da base local (prisma/seed.ts)
    expect([...texto.matchAll(/INSERT INTO "(\w+)"/g)].map((m) => m[1])).toEqual(["planos_frivo"]);
    expect(texto).not.toMatch(/FUNDADOR/);
    expect(texto).toMatch(/ON CONFLICT \("ordem"\) DO NOTHING;/);
    expect([...texto.matchAll(/CREATE TABLE IF NOT EXISTS "(\w+)"/g)].map((m) => m[1])).toEqual(TABELAS);
    // ALTER só nas tabelas novas: as chaves e, para quem rodou uma versão anterior deste arquivo, só ADD COLUMN IF NOT EXISTS
    expect(new Set([...texto.matchAll(/ALTER TABLE "(\w+)"/g)].map((m) => m[1])))
      .toEqual(new Set(["planos_frivo", "assinaturas_frivo", "cobrancas_frivo", "cupons_frivo", "cupons_frivo_usos", "assinaturas_frivo_eventos"]));
    for (const m of texto.matchAll(/ALTER TABLE "\w+" (\w+ \w+)/g)) expect(["ADD CONSTRAINT", "ADD COLUMN"]).toContain(m[1]);
    expect([...texto.matchAll(/ADD COLUMN (?!IF NOT EXISTS)/g)]).toEqual([]);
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
    expect(colunas("planos_frivo")).toBe("id,ordem,nome,valor_centavos,dias_teste,ativo,descricao,limite_tecnicos,limite_usuarios_escritorio,frivo_ia,licitacoes,limite_ia_teste,criado_em,atualizado_em");
    expect(colunas("assinaturas_frivo")).toBe("id,empresa_id,plano_id,situacao,teste_ate,forma_pagamento,valor_centavos,asaas_cliente_id,asaas_assinatura_id,assinando_em,primeiro_pagamento_em,avisos_teste,cupom_id,valor_cheio_centavos,desconto_ate,desconto_avisado_em,desconto_encerrado_em,teste_desde,preco_garantido_ate,reajuste_centavos,reajuste_em,reajuste_avisado_em,reajuste_aplicado_em,criado_em,atualizado_em");
    expect(colunas("cobrancas_frivo")).toBe("id,assinatura_id,empresa_id,asaas_cobranca_id,valor_centavos,vencimento,situacao,forma,link_pagamento,paga_em,criado_em,atualizado_em");
    expect(colunas("avisos_asaas")).toBe("id,evento_id,tipo,asaas_cobranca_id,resultado,recebido_em,processado_em");
    expect(colunas("cupons_frivo")).toBe("id,codigo,dias_teste,tipo_desconto,valor_desconto,meses,plano_id,valido_ate,limite_usos,usos,primeira_contratacao,pausado,criado_em,atualizado_em");
    expect(colunas("cupons_frivo_usos")).toBe("id,cupom_id,empresa_id,cnpj,dias_teste,tipo_desconto,valor_desconto,meses,plano_id,preco_travado_centavos,origem,criado_em");
    expect(colunas("assinaturas_frivo_eventos")).toBe("id,empresa_id,tipo,descricao,autor_nome,criado_em");
    expect(sql(`SELECT count(*) FROM pg_constraint WHERE connamespace = '${SCHEMA}'::regnamespace AND contype = 'f'`)).toBe("8");
    expect(sql(`SELECT count(*) FROM "cupons_frivo"`)).toBe("0");
  });

  it("os planos iniciais aprovados; rodar de novo não sobrescreve o que o painel mudou", () => {
    const planos = () => sql(`SELECT string_agg(concat_ws('|', ordem, nome, valor_centavos, dias_teste, coalesce(limite_tecnicos::text,'-'), coalesce(limite_usuarios_escritorio::text,'-'), frivo_ia, licitacoes, coalesce(limite_ia_teste::text,'-')), ';' ORDER BY ordem) FROM "planos_frivo"`);
    expect(planos()).toBe("1|Essencial|39700|0|5|3|f|f|-;2|Completo|69700|30|15|-|t|t|-");
    sql(`UPDATE "planos_frivo" SET valor_centavos = 42000, limite_usuarios_escritorio = 8 WHERE ordem = 2`);
    psql(["-f", ARQUIVO]);
    expect(planos()).toBe("1|Essencial|39700|0|5|3|f|f|-;2|Completo|42000|30|15|8|t|t|-");
  });

  it("padrões, os únicos (um plano por posição, uma assinatura por empresa, um evento uma vez) e a cascata", () => {
    sql(`DELETE FROM "planos_frivo"`);
    sql(`INSERT INTO "planos_frivo" ("id","ordem","nome","atualizado_em") VALUES ('p1',1,'Essencial',now())`);
    expect(sql(`SELECT coalesce(valor_centavos::text,'nulo') || ',' || dias_teste || ',' || ativo || ',' || frivo_ia || ',' || licitacoes || ',' || coalesce(limite_tecnicos::text,'nulo') FROM "planos_frivo"`)).toBe("nulo,0,true,false,false,nulo");
    expect(() => sql(`INSERT INTO "planos_frivo" ("id","ordem","nome","atualizado_em") VALUES ('p2',1,'Outro',now())`)).toThrow();
    sql(`INSERT INTO "assinaturas_frivo" ("id","empresa_id","plano_id","atualizado_em") VALUES ('a1','e1','p1',now())`);
    expect(sql(`SELECT cardinality(avisos_teste) FROM "assinaturas_frivo"`)).toBe("0");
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

  it("cupons: código único, um uso por CNPJ, o cupom usado não se apaga e o histórico vai com a empresa", () => {
    sql(`INSERT INTO "cupons_frivo" ("id","codigo","atualizado_em") VALUES ('k1','FUNDADOR',now())`);
    expect(sql(`SELECT usos || ',' || primeira_contratacao || ',' || pausado FROM "cupons_frivo"`)).toBe("0,true,false");
    expect(() => sql(`INSERT INTO "cupons_frivo" ("id","codigo","atualizado_em") VALUES ('k2','FUNDADOR',now())`)).toThrow();
    sql(`INSERT INTO "empresas" VALUES ('e2')`);
    sql(`INSERT INTO "cupons_frivo_usos" ("id","cupom_id","empresa_id","cnpj") VALUES ('u1','k1','e2','12345678000190')`);
    expect(sql(`SELECT origem FROM "cupons_frivo_usos"`)).toBe("EMPRESA");
    // O mesmo CNPJ não usa o mesmo cupom de novo, nem com outro cadastro
    expect(() => sql(`INSERT INTO "cupons_frivo_usos" ("id","cupom_id","empresa_id","cnpj") VALUES ('u2','k1','e1','12345678000190')`)).toThrow();
    expect(() => sql(`DELETE FROM "cupons_frivo" WHERE id = 'k1'`)).toThrow();
    sql(`UPDATE "assinaturas_frivo" SET cupom_id = 'k1' WHERE id = 'a1'`);
    sql(`INSERT INTO "assinaturas_frivo_eventos" ("id","empresa_id","tipo","descricao") VALUES ('h1','e2','CUPOM','Cupom FUNDADOR aplicado')`);
    sql(`DELETE FROM "empresas" WHERE id = 'e2'`);
    expect(sql(`SELECT count(*) FROM "cupons_frivo_usos"`) + sql(`SELECT count(*) FROM "assinaturas_frivo_eventos"`)).toBe("00");
    sql(`DELETE FROM "cupons_frivo" WHERE id = 'k1'`);
    expect(sql(`SELECT coalesce(cupom_id,'sem cupom') FROM "assinaturas_frivo"`)).toBe("sem cupom");
  });
});
