/**
 * O SQL de produção (prisma/sql/2027-07-22_nbs_por_servico.sql) rodado de verdade num PostgreSQL descartável, por cima de
 * um banco igual ao de hoje (sem o que é novo), com serviço e nota já gravados:
 *  - cria UMA tabela (vazia) e DUAS colunas (vazias), e nada mais; o serviço e a nota continuam iguais;
 *  - é idempotente (roda três vezes sem erro) e dá exatamente o que o Prisma espera (comparado com `prisma db push`);
 *  - um padrão por item em cada empresa; apagar a empresa leva os dela.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/sql-nbs-por-servico
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-22_nbs_por_servico.sql");
const SCHEMA = `teste_sql_nbs_${process.pid}`;
const PRISMA = `teste_sql_nbs_p_${process.pid}`;
const T = "nbs_itens";

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const pushPrisma = (schema: string) => execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
  cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}` }, stdio: "pipe",
});
/** Todas as colunas, índices e chaves do schema (o que muda, muda aqui) */
const retrato = (schema: string) => [
  sql(`SELECT table_name || '.' || column_name || ' ' || data_type || ' ' || coalesce(character_maximum_length::text, '') || ' ' || is_nullable || ' ' || coalesce(column_default, '')
    FROM information_schema.columns WHERE table_schema = '${schema}' ORDER BY 1`, schema),
  sql(`SELECT indexdef FROM pg_indexes WHERE schemaname = '${schema}' ORDER BY indexname`, schema),
  sql(`SELECT conname || ' ' || pg_get_constraintdef(c.oid) FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' ORDER BY conname`, schema),
].join("\n").replaceAll(`${schema}.`, "").split("\n");

describe.skipIf(!URL)("SQL da NBS por serviço e por item", () => {
  let antes: string[] = [];
  beforeAll(() => {
    pushPrisma(SCHEMA);
    pushPrisma(PRISMA);
    // O banco de hoje: sem a tabela e as colunas novas, com serviço e nota gravados
    sql(`DROP TABLE "${T}"; ALTER TABLE "servicos" DROP COLUMN "codigo_nbs"; ALTER TABLE "notas_fiscais" DROP COLUMN "codigo_nbs"`);
    sql(`INSERT INTO "empresas" ("id", "nome", "cnpj", "email", "atualizado_em") VALUES ('e1', 'Um', '1', 'a@x.com', now()), ('e2', 'Dois', '2', 'b@x.com', now())`);
    sql(`INSERT INTO "servicos" ("id", "empresa_id", "nome", "codigo_lc116") VALUES ('s1', 'e1', 'Limpeza', '14.01')`);
    antes = retrato(SCHEMA);
    psql(["-f", ARQUIVO]);
  }, 240_000);
  afterAll(() => { if (URL) for (const s of [SCHEMA, PRISMA]) sql(`DROP SCHEMA IF EXISTS "${s}" CASCADE`); });

  it("cria só a tabela e as duas colunas, vazias; o serviço continua igual", () => {
    const depois = retrato(SCHEMA);
    expect(antes.filter((l) => !depois.includes(l))).toEqual([]);
    const novas = depois.filter((l) => !antes.includes(l));
    expect(novas.filter((l) => !l.includes(T))).toEqual(["notas_fiscais.codigo_nbs character varying 9 YES ", "servicos.codigo_nbs character varying 9 YES "]);
    expect(sql(`SELECT count(*) FROM "${T}"`)).toBe("0");
    expect(sql(`SELECT "nome" || '|' || "codigo_lc116" || '|' || ("codigo_nbs" IS NULL) FROM "servicos"`)).toBe("Limpeza|14.01|true");
  });
  it("dá exatamente o que o Prisma espera", () => {
    expect(retrato(SCHEMA).sort()).toEqual(retrato(PRISMA).sort());
  });
  it("um padrão por item em cada empresa; roda de novo sem erro e sem mudar nada; apagar a empresa leva os dela", () => {
    const inserir = (id: string, e: string) => sql(`INSERT INTO "${T}" ("id", "empresa_id", "codigo_lc116", "codigo_nbs") VALUES ('${id}', '${e}', '14.01', '120016000')`);
    inserir("n1", "e1"); inserir("n2", "e2");
    expect(() => inserir("n3", "e1")).toThrow(/nbs_itens_empresa_id_codigo_lc116_key/);
    const depois = retrato(SCHEMA);
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect(retrato(SCHEMA)).toEqual(depois);
    expect(sql(`SELECT count(*) FROM "${T}"`)).toBe("2");
    sql(`DELETE FROM "empresas" WHERE "id" = 'e2'`);
    expect(sql(`SELECT string_agg("id", ',') FROM "${T}"`)).toBe("n1");
  });
});
