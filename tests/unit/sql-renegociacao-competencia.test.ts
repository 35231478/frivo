/**
 * prisma/sql/2027-07-05_renegociacao_competencia.sql num PostgreSQL de verdade, três vezes: a coluna nasce vazia, nenhum
 * dado muda e a 2ª e a 3ª rodadas não mudam nada.
 *   PG_TESTE_URL="postgresql://…" npx vitest run tests/unit/sql-renegociacao-competencia
 */
import { execFileSync } from "node:child_process";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const URL = process.env.PG_TESTE_URL;
const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-07-05_renegociacao_competencia.sql");
const SCHEMA = `teste_reneg_comp_${process.pid}`;
const psql = (args: string[]) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();
const sql = (q: string) => psql(["-c", q]);

describe.skipIf(!URL)("SQL da competência da renegociação", () => {
  beforeAll(() => {
    sql(`CREATE SCHEMA ${SCHEMA}`);
    sql(`CREATE TABLE contas_receber (id text PRIMARY KEY, status text, valor numeric(12,2)); INSERT INTO contas_receber VALUES ('a', 'RENEGOCIADO', 100.10), ('b', 'A_RECEBER', 50)`);
  });
  afterAll(() => { sql(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`); });

  it("coluna vazia, dado intacto, repetível", () => {
    for (let k = 0; k < 3; k++) {
      psql(["--single-transaction", "-f", ARQUIVO]);
      expect(sql("SELECT id, status, valor, competencia_renegociacao FROM contas_receber ORDER BY id")).toBe("a|RENEGOCIADO|100.10|\nb|A_RECEBER|50.00|");
    }
    expect(sql(`SELECT data_type || ':' || is_nullable FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND column_name = 'competencia_renegociacao'`)).toBe("date:YES");
  });
});
