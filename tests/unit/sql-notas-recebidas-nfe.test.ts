/**
 * NOTAS RECEBIDAS PR3 — o SQL de produção da manifestação da NF-e rodado de verdade num PostgreSQL, numa transação só,
 * TRÊS vezes, num schema descartável com as duas tabelas como estão HOJE (só as colunas usadas): as 5 colunas da
 * manifestação no fim de notas_recebidas (opcionais, com CHECK), recebidas_nfe_em no fim de empresa_fiscal, e as
 * linhas que já existiam sem nenhuma mudança.
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/sql-notas-recebidas-nfe
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-06-29_notas_recebidas_nfe.sql");
const SCHEMA = `teste_sql_recebidas_nfe_${process.pid}`;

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
const linhas = () => sql("SELECT string_agg(id || '=' || tipo || '/' || situacao || '/' || COALESCE(manifestacao, '-'), ',' ORDER BY id) FROM notas_recebidas");

describe.skipIf(!URL)("SQL de produção: a manifestação da NF-e recebida (PostgreSQL real)", () => {
  let antesNotas = "";
  let antesFiscal = "";
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`]);
    sql(`
      CREATE TABLE "notas_recebidas" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "tipo" TEXT NOT NULL, "chave" VARCHAR(50) NOT NULL,
        "situacao" TEXT NOT NULL DEFAULT 'A_INFORMAR', "xml_completo" BOOLEAN NOT NULL DEFAULT true);
      CREATE TABLE "empresa_fiscal" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL UNIQUE, "recebidas_ativa" BOOLEAN NOT NULL DEFAULT false,
        "recebidas_erro_em" TIMESTAMP(3));
      INSERT INTO notas_recebidas (id, empresa_id, tipo, chave, situacao) VALUES ('n1', 'e1', 'NFSE', 'a', 'IMPORTADA'), ('n2', 'e1', 'NFSE', 'b', 'A_INFORMAR');
      INSERT INTO empresa_fiscal (id, empresa_id, recebidas_ativa) VALUES ('f1', 'e1', true);
    `);
    antesNotas = colunas("notas_recebidas");
    antesFiscal = colunas("empresa_fiscal");
    rodar();
  });
  afterAll(() => { if (!process.env.MANTER) execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]); });

  it("só colunas novas no fim, todas opcionais; as linhas que já existiam ficam como estavam", () => {
    const notas = colunas("notas_recebidas");
    expect(notas.startsWith(antesNotas)).toBe(true);
    expect(notas.slice(antesNotas.length + 1).split(",")).toEqual([
      "manifestacao:text:YES", "manifestacao_situacao:text:YES", "manifestacao_em:timestamp without time zone:YES",
      "manifestacao_resposta:text:YES", "manifestacao_justificativa:text:YES",
    ]);
    const fiscal = colunas("empresa_fiscal");
    expect(fiscal.startsWith(antesFiscal)).toBe(true);
    expect(fiscal.slice(antesFiscal.length + 1)).toBe("recebidas_nfe_em:timestamp without time zone:YES");
    expect(linhas()).toBe("n1=NFSE/IMPORTADA/-,n2=NFSE/A_INFORMAR/-");
    expect(sql("SELECT count(*) FROM empresa_fiscal WHERE recebidas_nfe_em IS NOT NULL")).toBe("0");
  });

  it("os CHECK: só as manifestações e situações conhecidas (ou vazio)", () => {
    sql("INSERT INTO notas_recebidas (id, empresa_id, tipo, chave, manifestacao, manifestacao_situacao) VALUES ('n3', 'e1', 'NFE', 'c', 'CONFIRMACAO', 'PROCESSANDO')");
    for (const m of ["CIENCIA", "DESCONHECIMENTO", "NAO_REALIZADA"]) sql(`UPDATE notas_recebidas SET manifestacao = '${m}' WHERE id = 'n3'`);
    for (const s of ["REGISTRADA", "REJEITADA"]) sql(`UPDATE notas_recebidas SET manifestacao_situacao = '${s}' WHERE id = 'n3'`);
    expect(falha("UPDATE notas_recebidas SET manifestacao = 'CONFIRMADA' WHERE id = 'n3'")).toMatch(/notas_recebidas_manifestacao_check/);
    expect(falha("UPDATE notas_recebidas SET manifestacao_situacao = 'CONCLUIDO' WHERE id = 'n3'")).toMatch(/notas_recebidas_manifestacao_situacao_check/);
    sql("UPDATE notas_recebidas SET manifestacao = NULL, manifestacao_situacao = NULL WHERE id = 'n3'");
  });

  it("2ª e 3ª rodadas: nada muda (nem os dados gravados depois da 1ª)", () => {
    sql("UPDATE notas_recebidas SET manifestacao = 'CONFIRMACAO', manifestacao_situacao = 'REGISTRADA', manifestacao_justificativa = 'x' WHERE id = 'n3'");
    sql("UPDATE empresa_fiscal SET recebidas_nfe_em = '2026-12-21 10:00' WHERE id = 'f1'");
    const antes = [colunas("notas_recebidas"), colunas("empresa_fiscal"), linhas()];
    rodar();
    rodar();
    expect([colunas("notas_recebidas"), colunas("empresa_fiscal"), linhas()]).toEqual(antes);
    expect(sql("SELECT manifestacao_justificativa FROM notas_recebidas WHERE id = 'n3'")).toBe("x");
    expect(sql("SELECT to_char(recebidas_nfe_em, 'YYYY-MM-DD HH24:MI') FROM empresa_fiscal")).toBe("2026-12-21 10:00");
    expect(sql(`SELECT count(*) FROM pg_constraint WHERE conname LIKE 'notas_recebidas_manifestacao%'`)).toBe("2");
  });
});
