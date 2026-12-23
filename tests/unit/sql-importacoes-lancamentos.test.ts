/**
 * IMPORTAÇÕES — o SQL de produção dos lançamentos de cada arquivo, rodado de verdade num PostgreSQL depois do SQL da
 * fila (de que ele depende), TRÊS vezes, num schema descartável: a tabela nova com os CHECK, a ordem única no arquivo e
 * as chaves estrangeiras. A fila que já existia não muda.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/sql-importacoes-lancamentos
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const arquivo = (n: string) => path.resolve(__dirname, "../../prisma/sql", n);
const SCHEMA = `teste_sql_lancamentos_${process.pid}`;
const TABELA = "documentos_importados_lancamentos";

function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", arquivo("2027-07-05_importacoes_lancamentos.sql")]);
const falha = (q: string) => { try { sql(q); return "gravou"; } catch (e) { return String((e as { stderr?: string }).stderr ?? e); } };
const colunas = (t: string) => sql(`SELECT string_agg(column_name || ':' || data_type || ':' || is_nullable, ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = '${t}'`);
const inserir = (id: string, doc: string, ordem: number) => `INSERT INTO ${TABELA} (id, empresa_id, documento_id, ordem) VALUES ('${id}', 'e1', '${doc}', ${ordem})`;

describe.skipIf(!URL)("SQL de produção: os lançamentos das Importações (PostgreSQL real)", () => {
  const JA_EXISTIAM = ["empresas", "contas_pagar", "contas_receber", "usuarios", "documentos_importados"];
  let antes: string[] = [];
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`]);
    sql(`${["empresas", "contas_pagar", "contas_receber", "usuarios"].map((t) => `CREATE TABLE "${t}" ("id" TEXT PRIMARY KEY);`).join(" ")}
      INSERT INTO empresas VALUES ('e1'); INSERT INTO contas_pagar VALUES ('p1'); INSERT INTO contas_receber VALUES ('r1'); INSERT INTO usuarios VALUES ('u1');`);
    psql(["-f", arquivo("2027-06-30_importacoes_fila.sql")]);
    sql("INSERT INTO documentos_importados (id, empresa_id, nome, tipo, tamanho, sha256) VALUES ('d1', 'e1', 'a.pdf', 'application/pdf', 10, 'x'), ('d2', 'e1', 'b.pdf', 'application/pdf', 10, 'y')");
    antes = JA_EXISTIAM.map(colunas);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]); });

  it("a tabela nova, com os padrões; as que já existiam ficam como estavam", () => {
    expect(JA_EXISTIAM.map(colunas)).toEqual(antes);
    expect(colunas(TABELA).split(",")).toEqual([
      "id:text:NO", "empresa_id:text:NO", "documento_id:text:NO", "ordem:integer:NO", "pagina:integer:YES", "lado:text:NO", "leitura:jsonb:YES", "situacao:text:NO",
      "conta_pagar_id:text:YES", "conta_receber_id:text:YES", "criado_em:timestamp without time zone:NO", "resolvido_em:timestamp without time zone:YES", "resolvido_por_id:text:YES",
    ]);
    sql(inserir("l1", "d1", 1));
    expect(sql(`SELECT lado || '/' || situacao FROM ${TABELA}`)).toBe("DESPESA/PENDENTE");
    expect(sql("SELECT count(*) FROM documentos_importados")).toBe("2");
  });

  it("os CHECK, a ordem única no arquivo e as chaves estrangeiras", () => {
    const mudar = (o: string) => `UPDATE ${TABELA} SET ${o} WHERE id = 'l1'`;
    for (const ok of ["lado = 'RECEITA'", "situacao = 'LANCADO'", "situacao = 'DESCARTADO'", "pagina = 3"]) sql(mudar(ok));
    expect(falha(mudar("lado = 'OUTRO'"))).toMatch(/_lado_check/);
    expect(falha(mudar("situacao = 'PAGO'"))).toMatch(/_situacao_check/);
    expect(falha(mudar("pagina = 0"))).toMatch(/_pagina_check/);
    expect(falha(inserir("l2", "d1", 0))).toMatch(/_ordem_check/);
    expect(falha(inserir("l2", "d1", 1))).toMatch(/documento_id_ordem_key/);
    expect(falha(inserir("l2", "d9", 1))).toMatch(/documento_id_fkey/);
    sql(inserir("l2", "d2", 1));
    sql(mudar("conta_pagar_id = 'p1', conta_receber_id = 'r1', resolvido_por_id = 'u1'"));
    sql("DELETE FROM contas_pagar; DELETE FROM contas_receber; DELETE FROM usuarios;");
    expect(sql(`SELECT count(*) FROM ${TABELA} WHERE id = 'l1' AND conta_pagar_id IS NULL AND conta_receber_id IS NULL AND resolvido_por_id IS NULL`)).toBe("1");
    sql("DELETE FROM documentos_importados WHERE id = 'd2'");
    expect(sql(`SELECT string_agg(id, ',') FROM ${TABELA}`)).toBe("l1");
  });

  it("2ª e 3ª rodadas: nada muda", () => {
    const foto = () => [colunas(TABELA), sql(`SELECT string_agg(id || lado || situacao || pagina, ',') FROM ${TABELA}`), sql(`SELECT count(*) FROM pg_indexes WHERE schemaname = '${SCHEMA}' AND tablename = '${TABELA}'`)];
    const uma = foto();
    rodar(); rodar();
    expect(foto()).toEqual(uma);
    expect(uma[2]).toBe("5");
  });
});
