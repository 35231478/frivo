/**
 * F9 (docs/fluxo-extrato/proposta.md, Parte 6): os dois SQL de produção das contas financeiras
 * (prisma/sql/2027-05-20_contas_financeiras.sql e 2027-05-20_contas_financeiras_cartao.sql) rodados de verdade num
 * PostgreSQL descartável: "contas_bancarias" fica IDÊNTICA à que o Prisma espera (colunas, índices, chaves),
 * idempotente (3×), só aditivo (as contas de antes ficam como estavam), e os CHECKs a mais.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-contas-financeiras
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVOS = ["2027-05-20_contas_financeiras.sql", "2027-05-20_contas_financeiras_cartao.sql"].map((f) => path.join(RAIZ, "prisma/sql", f));
const SCHEMA = `teste_contas_fin_sql_${process.pid}`;
const PRISMA = `teste_contas_fin_sql_prisma_${process.pid}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const push = (schema: string) => {
  const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
  execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
};
const colunas = (schema: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(character_maximum_length::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = 'contas_bancarias' ORDER BY column_name`);
const indices = (schema: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = 'contas_bancarias' ORDER BY indexname`);
const chaves = (schema: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.contas_bancarias'::regclass AND contype <> 'c' ORDER BY conname`);
const checks = (schema: string) => sql(`SELECT conname FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.contas_bancarias'::regclass AND contype = 'c' ORDER BY conname`);
const NOVAS = ["tipo", "modalidade", "cartao_final", "cartao_bandeira", "conta_pagamento_id", "dia_fechamento", "dia_vencimento"];
const nova = (id: string, extra = "") => `INSERT INTO "empresas" ("id", "nome", "cnpj", "email", "atualizado_em") SELECT 'e1', 'E', '1', 'e@x', now() WHERE NOT EXISTS (SELECT 1 FROM "empresas");
  INSERT INTO "contas_bancarias" ("id", "empresa_id", "nome", "atualizado_em"${extra ? ", " + extra.split("=")[0] : ""}) VALUES ('${id}', 'e1', '${id}', now()${extra ? ", " + extra.split("=")[1] : ""})`;

describe.skipIf(!URL)("SQL de produção: contas financeiras (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    push(PRISMA);
    // A tabela de antes: o schema inteiro do Prisma sem as colunas novas (só aqui, num banco descartável)
    push(SCHEMA);
    sql(`ALTER TABLE "contas_bancarias" ${NOVAS.map((c) => `DROP COLUMN "${c}" CASCADE`).join(", ")}`);
    sql(nova("antiga"));
    for (let i = 0; i < 3; i++) for (const f of ARQUIVOS) psql(["-f", f]); // 3×: idempotente
  }, 240_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("contas_bancarias fica IDÊNTICA à que o Prisma espera: colunas, tipos, índices e chaves", () => {
    expect(colunas(SCHEMA)).toBe(colunas(PRISMA));
    expect(indices(SCHEMA)).toBe(indices(PRISMA));
    expect(chaves(SCHEMA)).toBe(chaves(PRISMA));
    expect(chaves(SCHEMA)).toMatch(/contas_bancarias_conta_pagamento_id_fkey FOREIGN KEY \(conta_pagamento_id\) REFERENCES contas_bancarias\(id\) ON UPDATE CASCADE ON DELETE RESTRICT/);
  });

  it("os CHECKs, uma vez só mesmo rodando 3×", () => {
    expect(checks(SCHEMA).split("\n")).toEqual([
      "contas_bancarias_cartao_bandeira_check", "contas_bancarias_cartao_final_check", "contas_bancarias_conta_pagamento_outra_check",
      "contas_bancarias_dias_cartao_check", "contas_bancarias_modalidade_check", "contas_bancarias_tipo_check",
    ]);
    expect(() => sql(nova("x1", `"tipo"='OUTRO'`))).toThrow(/contas_bancarias_tipo_check/);
    expect(() => sql(nova("x2", `"modalidade"='PX'`))).toThrow(/contas_bancarias_modalidade_check/);
    expect(() => sql(nova("x3", `"cartao_final"='12a4'`))).toThrow(/contas_bancarias_cartao_final_check/);
    expect(() => sql(nova("x4", `"cartao_bandeira"='VISAX'`))).toThrow(/contas_bancarias_cartao_bandeira_check/);
    expect(() => sql(nova("x5", `"dia_fechamento"=32`))).toThrow(/contas_bancarias_dias_cartao_check/);
    expect(() => sql(nova("x6", `"conta_pagamento_id"='x6'`))).toThrow(/contas_bancarias_conta_pagamento_outra_check/);
  });

  it("a conta de antes fica como estava (tudo vazio); a conta que paga um cartão não se exclui", () => {
    expect(sql(`SELECT concat_ws('|', "tipo", "modalidade", "cartao_final", "conta_pagamento_id", "dia_fechamento") FROM "contas_bancarias" WHERE "id" = 'antiga'`)).toBe("");
    sql(nova("cartao", `"tipo","cartao_final","cartao_bandeira","conta_pagamento_id","dia_fechamento","dia_vencimento"='CARTAO_CREDITO','1234','VISA','antiga',5,12`));
    expect(() => sql(`DELETE FROM "contas_bancarias" WHERE "id" = 'antiga'`)).toThrow(/contas_bancarias_conta_pagamento_id_fkey/);
  });
});
