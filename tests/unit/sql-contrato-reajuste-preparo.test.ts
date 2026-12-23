/**
 * O SQL de produção do reajuste do mês (2027-07-04_contrato_reajuste_preparo.sql) rodado de verdade num PostgreSQL,
 * numa transação só, TRÊS vezes, num schema descartável com as tabelas como estão HOJE:
 *  - o aceite nasce desligado em todos; o reajuste antigo fica sem itens guardados; nenhum valor de contrato muda;
 *  - um preparo por contrato × ano, que sai junto com o contrato.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-contrato-reajuste-preparo
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-07-04_contrato_reajuste_preparo.sql");
const SCHEMA = `teste_ct_reaj_preparo_${process.pid}`;

function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);
const falha = (q: string) => { try { sql(q); return "gravou"; } catch (e) { return String((e as { stderr?: string }).stderr ?? e); } };
const preparo = (id: string, ct: string, ano: number) => `INSERT INTO reajustes_preparo (id, empresa_id, contrato_id, ano_referencia, indice, percentual) VALUES ('${id}', 'e1', '${ct}', ${ano}, 'IPCA', 4.46)`;

describe.skipIf(!URL)("SQL de produção: preparo do reajuste (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`]);
    sql(`
      CREATE TABLE "contratos" ("id" TEXT PRIMARY KEY, "numero" TEXT NOT NULL, "valor_mensal" DECIMAL(10,2));
      CREATE TABLE "reajustes_contrato" ("id" TEXT PRIMARY KEY, "contrato_id" TEXT NOT NULL REFERENCES "contratos" ("id") ON DELETE CASCADE, "valor_novo" DECIMAL(10,2) NOT NULL);
      INSERT INTO "contratos" VALUES ('c1', 'CT-1', 1000), ('c2', 'CT-2', 2500.50);
      INSERT INTO "reajustes_contrato" VALUES ('r1', 'c1', 1000);
    `);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]); });
  const contratos = () => sql(`SELECT string_agg(id || '=' || valor_mensal || '/' || reajuste_exige_aceite, ',' ORDER BY id) FROM contratos`);

  it("1ª rodada: colunas e tabela novas, sem mudar valor nem histórico", () => {
    expect(contratos()).toBe("c1=1000.00/false,c2=2500.50/false");
    expect(sql(`SELECT id || '|' || valor_novo || '|' || coalesce(itens_antes::text, '-') FROM reajustes_contrato`)).toBe("r1|1000.00|-");
    expect(sql(`SELECT count(*) FROM reajustes_preparo`)).toBe("0");
  });

  it("um preparo por contrato e ano; outro ano passa; contrato que não existe, não", () => {
    expect(falha(preparo("p1", "c1", 2027))).toBe("gravou");
    expect(falha(preparo("p2", "c1", 2027))).toMatch(/duplicate key/);
    expect(falha(preparo("p3", "c1", 2028))).toBe("gravou");
    expect(falha(preparo("p4", "nada", 2027))).toMatch(/foreign key/);
  });

  it("2ª e 3ª rodadas: nada muda; o preparo sai junto com o contrato", () => {
    sql(`UPDATE contratos SET reajuste_exige_aceite = true WHERE id = 'c2'`);
    rodar(); rodar();
    expect(contratos()).toBe("c1=1000.00/false,c2=2500.50/true");
    expect(sql(`SELECT string_agg(id, ',' ORDER BY id) FROM reajustes_preparo`)).toBe("p1,p3");
    sql(`DELETE FROM contratos WHERE id = 'c1'`);
    expect(sql(`SELECT count(*) FROM reajustes_preparo`)).toBe("0");
  });

  it("as colunas do SQL são as do schema.prisma", async () => {
    const { Prisma } = await import("@prisma/client");
    const modelo = Prisma.dmmf.datamodel.models.find((m) => m.name === "ReajustePreparo")!;
    const doSchema = modelo.fields.filter((f) => f.kind !== "object").map((f) => f.dbName ?? f.name).sort();
    expect(sql(`SELECT string_agg(column_name, ',' ORDER BY column_name) FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'reajustes_preparo'`).split(",").sort()).toEqual(doSchema);
  });
});
