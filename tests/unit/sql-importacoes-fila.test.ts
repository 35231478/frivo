/**
 * IMPORTAÇÕES — o SQL de produção da fila rodado de verdade num PostgreSQL, numa transação só, TRÊS vezes, num schema
 * descartável com as tabelas de que ele depende como estão HOJE (só o id): a fila com os CHECK da origem e da
 * situação, o mesmo arquivo uma vez só por empresa, e as chaves estrangeiras (empresa apaga junto; conta e usuário
 * apagados deixam a linha, sem o vínculo), e a caixa de e-mail de entrada de cada empresa. As tabelas que já existiam
 * não mudam.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/sql-importacoes-fila
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-06-30_importacoes_fila.sql");
const SCHEMA = `teste_sql_importacoes_${process.pid}`;

function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` },
    encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["--single-transaction", "-f", ARQUIVO]);
const falha = (q: string) => { try { sql(q); return "gravou"; } catch (e) { return String((e as { stderr?: string }).stderr ?? e); } };
const colunas = (t: string) => sql(`SELECT string_agg(column_name || ':' || data_type || ':' || is_nullable, ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = '${t}'`);
const inserir = (id: string, extra = "") => `INSERT INTO documentos_importados (id, empresa_id, nome, tipo, tamanho, sha256${extra ? `, ${extra.split("=")[0]}` : ""}) VALUES ('${id}', 'e1', 'a.pdf', 'application/pdf', 10, '${id}'${extra ? `, ${extra.split("=")[1]}` : ""})`;

describe.skipIf(!URL)("SQL de produção: a fila de Importações (PostgreSQL real)", () => {
  let antes: string[] = [];
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`]);
    sql(`
      CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "contas_pagar" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY);
      INSERT INTO empresas VALUES ('e1'), ('e2'); INSERT INTO contas_pagar VALUES ('c1'); INSERT INTO usuarios VALUES ('u1');
    `);
    antes = ["empresas", "contas_pagar", "usuarios"].map(colunas);
    rodar();
  });
  afterAll(() => { if (!process.env.MANTER) execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]); });

  it("a tabela nova, com os padrões; as que já existiam ficam como estavam", () => {
    expect(["empresas", "contas_pagar", "usuarios"].map(colunas)).toEqual(antes);
    expect(colunas("documentos_importados").split(",")).toEqual([
      "id:text:NO", "empresa_id:text:NO", "origem:text:NO", "remetente:text:YES", "nome:text:NO", "tipo:text:NO", "tamanho:integer:NO",
      "conteudo:text:NO", "chave_arquivo:text:YES", "sha256:text:NO", "arquivo_pendente:boolean:NO", "situacao:text:NO", "leitura:jsonb:YES",
      "leitura_erro:text:YES", "lido_em:timestamp without time zone:YES", "conta_pagar_id:text:YES", "criado_por_id:text:YES",
      "criado_em:timestamp without time zone:NO", "resolvido_em:timestamp without time zone:YES", "resolvido_por_id:text:YES",
    ]);
    sql(inserir("d1"));
    expect(sql("SELECT origem || '/' || situacao || '/' || conteudo || '/' || arquivo_pendente FROM documentos_importados WHERE id = 'd1'")).toBe("UPLOAD/PENDENTE//false");
  });

  it("os CHECK, o mesmo arquivo uma vez por empresa e as chaves estrangeiras", () => {
    for (const s of ["LANCADO", "DESCARTADO", "PENDENTE"]) sql(`UPDATE documentos_importados SET situacao = '${s}' WHERE id = 'd1'`);
    for (const o of ["EMAIL", "WHATSAPP", "UPLOAD"]) sql(`UPDATE documentos_importados SET origem = '${o}' WHERE id = 'd1'`);
    expect(falha("UPDATE documentos_importados SET situacao = 'LANCADA' WHERE id = 'd1'")).toMatch(/documentos_importados_situacao_check/);
    expect(falha("UPDATE documentos_importados SET origem = 'FTP' WHERE id = 'd1'")).toMatch(/documentos_importados_origem_check/);
    expect(falha("INSERT INTO documentos_importados (id, empresa_id, nome, tipo, tamanho, sha256) VALUES ('d2', 'e1', 'b.pdf', 'application/pdf', 10, 'd1')")).toMatch(/documentos_importados_empresa_id_sha256_key/);
    sql("INSERT INTO documentos_importados (id, empresa_id, nome, tipo, tamanho, sha256) VALUES ('d3', 'e2', 'b.pdf', 'application/pdf', 10, 'd1')");
    expect(falha("INSERT INTO documentos_importados (id, empresa_id, nome, tipo, tamanho, sha256) VALUES ('d4', 'e9', 'b.pdf', 'application/pdf', 10, 'x')")).toMatch(/documentos_importados_empresa_id_fkey/);
    sql("UPDATE documentos_importados SET conta_pagar_id = 'c1', criado_por_id = 'u1', resolvido_por_id = 'u1', situacao = 'LANCADO' WHERE id = 'd1'");
    sql("DELETE FROM contas_pagar WHERE id = 'c1'; DELETE FROM usuarios WHERE id = 'u1';");
    expect(sql("SELECT situacao || '/' || COALESCE(conta_pagar_id, '-') || '/' || COALESCE(criado_por_id, '-') FROM documentos_importados WHERE id = 'd1'")).toBe("LANCADO/-/-");
    sql("DELETE FROM empresas WHERE id = 'e2'");
    expect(sql("SELECT count(*) FROM documentos_importados WHERE id = 'd3'")).toBe("0");
  });

  it("a caixa de e-mail de entrada: uma por empresa, endereço único, remetentes em lista e apaga junto com a empresa", () => {
    expect(colunas("importacoes_caixas_email").split(",")).toEqual([
      "empresa_id:text:NO", "endereco:text:NO", "ativa:boolean:NO", "remetentes:ARRAY:NO", "ultima_recusa_em:timestamp without time zone:YES",
      "ultima_recusa:text:YES", "criado_em:timestamp without time zone:NO", "atualizado_em:timestamp without time zone:NO",
    ]);
    sql("INSERT INTO empresas VALUES ('e3'), ('e4')");
    sql("INSERT INTO importacoes_caixas_email (empresa_id, endereco) VALUES ('e1', 'notas-aaaaaaaaaa')");
    expect(sql("SELECT ativa || '/' || cardinality(remetentes) FROM importacoes_caixas_email WHERE empresa_id = 'e1'")).toBe("true/0");
    sql("UPDATE importacoes_caixas_email SET remetentes = ARRAY['ana@contabil.test', '@nuvemconta.test'] WHERE empresa_id = 'e1'");
    expect(falha("INSERT INTO importacoes_caixas_email (empresa_id, endereco) VALUES ('e3', 'notas-aaaaaaaaaa')")).toMatch(/importacoes_caixas_email_endereco_key/);
    expect(falha("INSERT INTO importacoes_caixas_email (empresa_id, endereco) VALUES ('e1', 'notas-bbbbbbbbbb')")).toMatch(/importacoes_caixas_email_pkey/);
    expect(falha("INSERT INTO importacoes_caixas_email (empresa_id, endereco) VALUES ('e9', 'notas-cccccccccc')")).toMatch(/importacoes_caixas_email_empresa_id_fkey/);
    sql("INSERT INTO importacoes_caixas_email (empresa_id, endereco) VALUES ('e4', 'notas-dddddddddd')");
    sql("DELETE FROM empresas WHERE id = 'e4'");
    expect(sql("SELECT string_agg(empresa_id, ',') FROM importacoes_caixas_email")).toBe("e1");
  });

  it("2ª e 3ª rodadas: nada muda (nem os dados gravados depois da 1ª)", () => {
    const fotos = () => [
      colunas("documentos_importados"), sql("SELECT string_agg(id || '=' || situacao, ',' ORDER BY id) FROM documentos_importados"),
      colunas("importacoes_caixas_email"), sql("SELECT string_agg(empresa_id || '=' || endereco || '=' || array_to_string(remetentes, ';'), ',') FROM importacoes_caixas_email"),
    ];
    const antesDe = fotos();
    rodar();
    rodar();
    expect(fotos()).toEqual(antesDe);
    expect(sql(`SELECT count(*) FROM pg_indexes WHERE schemaname = '${SCHEMA}' AND tablename = 'importacoes_caixas_email'`)).toBe("2");
    expect(sql(`SELECT count(*) FROM pg_indexes WHERE schemaname = '${SCHEMA}' AND tablename = 'documentos_importados'`)).toBe("4");
  });
});
