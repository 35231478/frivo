/**
 * Cobrança C7: o SQL de produção do pagamento da fatura (prisma/sql/2027-06-29_fatura_cartao_pagamento.sql) rodado de
 * verdade num PostgreSQL descartável, por cima do banco de antes (o schema inteiro sem a coluna nova), com dados:
 *  - a coluna "transferencias_contas"."fatura_mes" fica IDÊNTICA à do Prisma;
 *  - as transferências de hoje ficam com ela vazia e nada mais muda;
 *  - idempotente (3×); o arquivo só tem ADD COLUMN IF NOT EXISTS, em transação.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-fatura-cartao-pagamento
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-29_fatura_cartao_pagamento.sql");
const SCHEMA = `teste_fatura_sql_${process.pid}`;
const PRISMA = `teste_fatura_sql_prisma_${process.pid}`;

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
const colunas = (schema: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || coalesce(character_maximum_length::text, '-') || ' ' || is_nullable || ' ' || coalesce(column_default, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = 'transferencias_contas' ORDER BY column_name`, schema);

describe("o arquivo é só aditivo", () => {
  const texto = readFileSync(ARQUIVO, "utf8");
  const comandos = texto.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("só ADD COLUMN IF NOT EXISTS, numa transação; nada de INSERT, UPDATE, DELETE, DROP", () => {
    expect(comandos).toMatch(/^\s*BEGIN;[\s\S]*COMMIT;\s*$/);
    expect(comandos).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP|TRUNCATE)\b/i);
    for (const l of comandos.split("\n").filter((x) => /^(ALTER TABLE|CREATE)/.test(x))) expect(l, l).toMatch(/IF NOT EXISTS/);
    expect(comandos).toContain(`ALTER TABLE "transferencias_contas" ADD COLUMN IF NOT EXISTS "fatura_mes" VARCHAR(7);`);
    expect(texto).toContain(`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-29_fatura_cartao_pagamento.sql`);
  });
});

describe.skipIf(!URL)("SQL de produção: pagamento da fatura do cartão (PostgreSQL real)", () => {
  let dadosAntes = "";
  const dados = () => sql(`SELECT string_agg(id || ' ' || conta_origem_id || ' ' || conta_destino_id || ' ' || data || ' ' || valor || ' ' || descricao, ';' ORDER BY id) FROM transferencias_contas`);

  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    push(PRISMA);
    push(SCHEMA);
    // O banco de antes: sem a coluna, com transferências gravadas (uma delas para o cartão)
    sql(`ALTER TABLE transferencias_contas DROP COLUMN "fatura_mes"`);
    sql(`INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Alfa', '1', 'a@x', now())`);
    sql(`INSERT INTO contas_bancarias (id, empresa_id, nome, tipo, atualizado_em) VALUES ('cc', 'e1', 'Itaú', 'CORRENTE', now()), ('cx', 'e1', 'Caixa', 'CAIXINHA', now()),
      ('ca', 'e1', 'Visa', 'CARTAO_CREDITO', now())`);
    sql(`INSERT INTO transferencias_contas (id, empresa_id, conta_origem_id, conta_destino_id, data, valor, descricao, atualizado_em) VALUES
      ('t1', 'e1', 'cc', 'cx', '2026-11-03', 150.00, 'Troco do caixa', now()), ('t2', 'e1', 'cc', 'ca', '2026-11-24', 700.30, 'Pagamento da fatura', now())`);
    dadosAntes = dados();
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]); // 3×: idempotente
  }, 240_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("a tabela fica IDÊNTICA à do Prisma", () => {
    expect(colunas(SCHEMA)).toBe(colunas(PRISMA));
    expect(colunas(SCHEMA)).toContain("fatura_mes character varying 7 YES -");
  });

  it("as transferências de hoje ficam com fatura_mes vazia e nada mais muda", () => {
    expect(dados()).toBe(dadosAntes);
    expect(sql(`SELECT count(*) FROM transferencias_contas WHERE fatura_mes IS NOT NULL`)).toBe("0");
  });
});
