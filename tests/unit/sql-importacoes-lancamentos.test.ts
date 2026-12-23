/**
 * IMPORTAÇÕES (auditoria de 23/12) — o SQL dos lançamentos rodado de verdade num PostgreSQL, numa transação só, TRÊS vezes,
 * por cima da fila e das automações como estão HOJE, com dados: tudo o que já existia continua despesa, um lançamento por
 * arquivo e regra da conciliação; os CHECK novos; a conta apagada deixa a linha; o arquivo apagado leva os lançamentos.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/sql-importacoes-lancamentos
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const PASTA = path.resolve(__dirname, "../../prisma/sql");
const SCHEMA = `teste_sql_importacoes_lanc_${process.pid}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = (arquivo = "2027-07-08_importacoes_lancamentos.sql") => psql(["--single-transaction", "-f", path.join(PASTA, arquivo)]);
const falha = (q: string) => { try { sql(q); return "gravou"; } catch (e) { return String((e as { stderr?: string }).stderr ?? e); } };
const colunas = (t: string) => sql(`SELECT string_agg(column_name || ':' || data_type || ':' || is_nullable, ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = '${t}'`).split(",");
const inserir = (id: string, extra: Record<string, string> = {}) => {
  const c = { id, empresa_id: "e1", nome: "a.pdf", tipo: "application/pdf", tamanho: "10", sha256: id, ...extra };
  return `INSERT INTO documentos_importados (${Object.keys(c).join(", ")}) VALUES (${Object.values(c).map((v) => `'${v}'`).join(", ")})`;
};

describe.skipIf(!URL)("SQL de produção: os lançamentos de Importações (PostgreSQL real)", () => {
  let antes: string[] = [];
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`]);
    sql(`
      CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY); CREATE TABLE "contas_pagar" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "contas_receber" ("id" TEXT PRIMARY KEY); CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "conciliacao_automacoes" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "texto" TEXT NOT NULL);
      INSERT INTO empresas VALUES ('e1'); INSERT INTO contas_pagar VALUES ('p1'); INSERT INTO contas_receber VALUES ('r1');
      INSERT INTO conciliacao_automacoes VALUES ('a1', 'e1', 'energia');
    `);
    rodar("2027-06-30_importacoes_fila.sql");
    sql(inserir("d1", { conta_pagar_id: "p1", situacao: "LANCADO" }));
    antes = colunas("documentos_importados");
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]); });

  it("só colunas novas; o que já existia fica como estava", () => {
    const depois = colunas("documentos_importados");
    expect(depois.slice(0, antes.length)).toEqual(antes);
    expect(depois.slice(antes.length)).toEqual([
      "tipo_lancamento:text:NO", "conta_receber_id:text:YES", "documento_origem_id:text:YES", "parte:integer:NO", "anexado:boolean:NO", "gravado_por_regra:text:YES",
    ]);
    expect(sql("SELECT situacao || '/' || conta_pagar_id || '/' || tipo_lancamento || '/' || parte || '/' || anexado FROM documentos_importados WHERE id = 'd1'")).toBe("LANCADO/p1/DESPESA/1/false");
    expect(sql("SELECT escopo FROM conciliacao_automacoes WHERE id = 'a1'")).toBe("EXTRATO");
  });

  it("os CHECK e as chaves estrangeiras", () => {
    expect(falha("UPDATE documentos_importados SET tipo_lancamento = 'OUTRO' WHERE id = 'd1'")).toMatch(/documentos_importados_tipo_lancamento_check/);
    expect(falha("UPDATE conciliacao_automacoes SET escopo = 'OUTRO' WHERE id = 'a1'")).toMatch(/conciliacao_automacoes_escopo_check/);
    sql("UPDATE conciliacao_automacoes SET escopo = 'DOCUMENTO' WHERE id = 'a1'");
    sql(inserir("d2", { tipo_lancamento: "RECEITA", conta_receber_id: "r1" }));
    expect(falha(inserir("d3", { conta_receber_id: "r9" }))).toMatch(/documentos_importados_conta_receber_id_fkey/);
    expect(falha(inserir("d3", { documento_origem_id: "d9" }))).toMatch(/documentos_importados_documento_origem_id_fkey/);
    sql(inserir("d2b", { documento_origem_id: "d2", parte: "2" }));
    sql("DELETE FROM contas_receber WHERE id = 'r1'");
    expect(sql("SELECT COALESCE(conta_receber_id, '-') FROM documentos_importados WHERE id = 'd2'")).toBe("-");
    sql("DELETE FROM documentos_importados WHERE id = 'd2'");
    expect(sql("SELECT string_agg(id, ',') FROM documentos_importados")).toBe("d1");
  });

  it("2ª e 3ª rodadas: nada muda", () => {
    const foto = () => [
      colunas("documentos_importados").join(), colunas("conciliacao_automacoes").join(), sql("SELECT row_to_json(d)::text FROM documentos_importados d"), sql("SELECT row_to_json(a)::text FROM conciliacao_automacoes a"),
      sql(`SELECT string_agg(indexname, ',' ORDER BY indexname) FROM pg_indexes WHERE schemaname = '${SCHEMA}'`),
      sql(`SELECT string_agg(conname, ',' ORDER BY conname) FROM pg_constraint WHERE connamespace = '${SCHEMA}'::regnamespace`),
    ];
    const uma = foto();
    rodar();
    rodar();
    expect(foto()).toEqual(uma);
    expect(uma[4]).toContain("documentos_importados_documento_origem_id_idx");
  });
});
