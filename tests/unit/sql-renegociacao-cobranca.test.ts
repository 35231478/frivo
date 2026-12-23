/**
 * O SQL da renegociação como no Conta Azul (desconto antecipado e lembrete), rodado de verdade três vezes numa
 * transação só, num schema descartável: duas colunas nulas novas, nenhuma conta gravada muda.
 *   PG_TESTE_URL=postgresql://ci:ci@localhost:5432/ci npx vitest run tests/unit/sql-renegociacao-cobranca
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-07-05_renegociacao_cobranca.sql");
const SCHEMA = `teste_reneg_cobr_${process.pid}`;
const psql = (args: string[]) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();

describe.skipIf(!URL)("SQL: desconto antecipado e lembrete da renegociação (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`]);
    psql(["-c", `CREATE TABLE "contas_receber" ("id" TEXT PRIMARY KEY, "valor" DECIMAL(12,2) NOT NULL); INSERT INTO contas_receber VALUES ('a', 100), ('b', 250.5);`]);
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`]); });

  it("três rodadas: as duas colunas entram nulas e os dados ficam", () => {
    for (let i = 0; i < 3; i++) {
      psql(["-f", ARQUIVO]);
      expect(psql(["-c", `SELECT string_agg(column_name || ':' || data_type || ':' || is_nullable, ',' ORDER BY column_name) FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND column_name IN ('desconto_antecipado', 'lembrete_dias_antes')`]))
        .toBe("desconto_antecipado:numeric:YES,lembrete_dias_antes:integer:YES");
      expect(psql(["-c", "SELECT string_agg(id || valor || COALESCE(desconto_antecipado::text, '-') || COALESCE(lembrete_dias_antes::text, '-'), ',' ORDER BY id) FROM contas_receber"])).toBe("a100.00--,b250.50--");
    }
  });
});
