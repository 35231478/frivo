/**
 * Agendador de relatórios — o SQL de produção (prisma/sql/2027-06-30_agendador_relatorios.sql) rodado de verdade num
 * PostgreSQL: schema descartável com a tabela de empresas como está hoje, roda o arquivo DUAS vezes e confere as duas
 * tabelas novas (colunas, padrões, índices, chaves e cascata). Só aditivo: nenhuma tabela existente muda.
 * Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-06-30_agendador_relatorios.sql");
const ARQUIVO_2 = path.resolve(__dirname, "../../prisma/sql/2027-07-07_agendador_periodo_recorrencia.sql");
const SCHEMA = `teste_sql_agendador_${process.pid}`;

function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` },
    encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const colunas = (t: string) => sql(`SELECT string_agg(column_name, ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = '${t}'`);

describe("SQL do agendador: só aditivo", () => {
  // "ON DELETE/UPDATE CASCADE" é a regra da chave nova, não um comando
  const texto = readFileSync(ARQUIVO, "utf8").replace(/--.*$/gm, "").replace(/ON (DELETE|UPDATE) CASCADE/g, "");
  it("cria duas tabelas e não toca em nada que existe", () => {
    expect(texto).toMatch(/^\s*BEGIN;/m);
    expect(texto).toMatch(/COMMIT;\s*$/);
    expect(texto).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|RENAME)\b/i);
    expect([...texto.matchAll(/CREATE TABLE IF NOT EXISTS "(\w+)"/g)].map((m) => m[1])).toEqual(["agendamentos_relatorio", "agendamento_relatorio_envios"]);
    expect([...texto.matchAll(/ALTER TABLE "(\w+)"/g)].map((m) => m[1])).toEqual(["agendamentos_relatorio", "agendamento_relatorio_envios"]);
  });
});

describe("SQL do período por relatório e da recorrência: só aditivo", () => {
  it("só colunas novas em agendamentos_relatorio, repetível", () => {
    const texto = readFileSync(ARQUIVO_2, "utf8").replace(/--.*$/gm, "");
    expect(texto).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|RENAME|TYPE)\b/i);
    const linhas = texto.split("\n").filter((l) => l.trim() && !/^(BEGIN|COMMIT);$/.test(l.trim()));
    for (const l of linhas) expect(l).toMatch(/^ALTER TABLE "agendamentos_relatorio" ADD COLUMN IF NOT EXISTS /);
    expect(linhas).toHaveLength(8);
  });
});

describe.skipIf(!URL)("SQL do agendador (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`]);
    sql(`CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY); INSERT INTO "empresas" VALUES ('e1');`);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]);
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]); });

  it("as colunas, os índices e as chaves; rodar duas vezes não duplica", () => {
    expect(colunas("agendamentos_relatorio")).toBe("id,empresa_id,nome,relatorios,formato,frequencia,dia_semana,dia_mes,destinatarios,ativo,responsavel_id,responsavel_nome,criado_em,atualizado_em");
    expect(colunas("agendamento_relatorio_envios")).toBe("id,empresa_id,agendamento_id,periodo,situacao,destinatarios,arquivos,tamanho_bytes,pendencias,erro,automatico,chave_automatica,enviado_por_id,enviado_por_nome,criado_em,concluido_em");
    expect(sql(`SELECT count(*) FROM pg_indexes WHERE schemaname = '${SCHEMA}' AND tablename = 'agendamentos_relatorio'`)).toBe("2");
    expect(sql(`SELECT count(*) FROM pg_indexes WHERE schemaname = '${SCHEMA}' AND tablename = 'agendamento_relatorio_envios'`)).toBe("3");
    expect(sql(`SELECT count(*) FROM pg_constraint WHERE connamespace = '${SCHEMA}'::regnamespace AND contype = 'f'`)).toBe("2");
  });

  it("padrões, a chave do dia única e a cascata (empresa leva agendamentos, agendamento leva o histórico)", () => {
    sql(`INSERT INTO "agendamentos_relatorio" ("id","empresa_id","nome","relatorios","frequencia","destinatarios","responsavel_id","responsavel_nome","atualizado_em")
         VALUES ('a1','e1','Mensal','{dre}','MENSAL','{x@y.exemplo}','u1','Marina',now())`);
    expect(sql(`SELECT formato || ',' || ativo FROM "agendamentos_relatorio" WHERE id = 'a1'`)).toBe("PDF,true");
    sql(`INSERT INTO "agendamento_relatorio_envios" ("id","empresa_id","agendamento_id","periodo","destinatarios","chave_automatica") VALUES ('v1','e1','a1','Novembro de 2026','{x@y.exemplo}','a1:2026-12-01')`);
    expect(sql(`SELECT situacao || ',' || tamanho_bytes || ',' || automatico || ',' || cardinality(arquivos) FROM "agendamento_relatorio_envios" WHERE id = 'v1'`)).toBe("ENVIANDO,0,false,0");
    expect(() => sql(`INSERT INTO "agendamento_relatorio_envios" ("id","empresa_id","agendamento_id","periodo","destinatarios","chave_automatica") VALUES ('v2','e1','a1','x','{}','a1:2026-12-01')`)).toThrow();
    sql(`DELETE FROM "empresas" WHERE id = 'e1'`);
    expect(sql(`SELECT count(*) FROM "agendamentos_relatorio"`) + sql(`SELECT count(*) FROM "agendamento_relatorio_envios"`)).toBe("00");
  });
});
