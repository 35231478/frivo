/**
 * O SQL de produção (prisma/sql/2027-05-26_historico_financeiro.sql) rodado de verdade num PostgreSQL descartável,
 * POR CIMA de um banco com despesas e pagamentos já em uso:
 *  - cria só "criado_por_id" em "contas_pagar", "usuario_id" em "pagamentos_conta_pagar" e a tabela
 *    "conta_pagar_eventos", com as chaves estrangeiras;
 *  - nenhuma despesa nem pagamento muda; nenhum INSERT, UPDATE nem DELETE no arquivo;
 *  - é idempotente (roda três vezes sem erro e sem mudar nada);
 *  - dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-historico-financeiro
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-05-26_historico_financeiro.sql");
const SCHEMA = `teste_hist_sql_${process.pid}`;
const PRISMA = `teste_hist_prisma_${process.pid}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

/** Produção hoje, reduzida ao que o arquivo toca */
const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "contas_pagar" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas" ("id"), "descricao" TEXT NOT NULL, "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
  CREATE TABLE "pagamentos_conta_pagar" ("id" TEXT PRIMARY KEY, "conta_pagar_id" TEXT NOT NULL REFERENCES "contas_pagar" ("id") ON DELETE CASCADE, "valor" DECIMAL(12,2) NOT NULL);
  INSERT INTO "empresas" VALUES ('e1', 'Clima Total');
  INSERT INTO "usuarios" VALUES ('u1', 'Marina');
  INSERT INTO "contas_pagar" VALUES ('cp1', 'e1', 'Aluguel', '2026-12-01 10:00:00'), ('cp2', 'e1', 'Energia', '2026-12-02 11:00:00');
  INSERT INTO "pagamentos_conta_pagar" VALUES ('p1', 'cp1', 500.00);
`;

const colunas = (schema: string, tabela: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ORDER BY column_name`);
const restricoes = (schema: string, tabela: string) => sql(`SELECT conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = to_regclass('${schema}."${tabela}"') ORDER BY conname`).replaceAll(`${schema}.`, "");
const indices = (schema: string, tabela: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${tabela}' ORDER BY indexname`).replaceAll(`${schema}.`, "");
const dados = () => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM (SELECT id, empresa_id, descricao, criado_em FROM contas_pagar) t`) + sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM (SELECT id, conta_pagar_id, valor FROM pagamentos_conta_pagar) t`);
const linhaDe = (texto: string, inicio: string) => texto.split("\n").find((l) => l.startsWith(inicio));

describe("o arquivo é só aditivo", () => {
  const texto = readFileSync(ARQUIVO, "utf8");
  const comandos = texto.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("ADD COLUMN e CREATE com IF NOT EXISTS, as chaves só se não existem, numa transação, sem INSERT, UPDATE, DELETE nem DROP", () => {
    expect(comandos).toContain(`ALTER TABLE "contas_pagar" ADD COLUMN IF NOT EXISTS "criado_por_id" TEXT;`);
    expect(comandos).toContain(`ALTER TABLE "pagamentos_conta_pagar" ADD COLUMN IF NOT EXISTS "usuario_id" TEXT;`);
    expect(comandos).toContain(`CREATE TABLE IF NOT EXISTS "conta_pagar_eventos"`);
    expect(comandos).toMatch(/BEGIN;[\s\S]*COMMIT;/);
    expect(comandos.replace(/ON (DELETE|UPDATE) (SET NULL|CASCADE)/g, "")).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP|TRUNCATE)\b/i);
    expect(texto).toContain(`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-05-26_historico_financeiro.sql`);
  });
});

describe.skipIf(!URL)("SQL de produção: histórico do financeiro (PostgreSQL real)", () => {
  let antes = "";

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    antes = dados();
    psql(["-f", ARQUIVO]);
  }, 120_000);

  afterAll(() => {
    if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("as duas colunas opcionais (vazias nas linhas de hoje), a tabela e as chaves; nenhum dado muda", () => {
    expect(linhaDe(colunas(SCHEMA, "contas_pagar"), "criado_por_id ")).toBe("criado_por_id text YES -");
    expect(linhaDe(colunas(SCHEMA, "pagamentos_conta_pagar"), "usuario_id ")).toBe("usuario_id text YES -");
    expect(sql(`SELECT count(*) FROM contas_pagar WHERE criado_por_id IS NOT NULL`)).toBe("0");
    expect(sql(`SELECT count(*) FROM pagamentos_conta_pagar WHERE usuario_id IS NOT NULL`)).toBe("0");
    expect(sql(`SELECT count(*) FROM conta_pagar_eventos`)).toBe("0");
    expect(dados()).toBe(antes);
  });

  it("é idempotente: roda de novo, com eventos gravados, sem erro e sem mudar nada", () => {
    sql(`INSERT INTO conta_pagar_eventos (id, empresa_id, conta_pagar_id, tipo, usuario_id) VALUES ('ev1', 'e1', 'cp1', 'EDITADA', 'u1')`);
    const retrato = () => ["contas_pagar", "pagamentos_conta_pagar", "conta_pagar_eventos"].map((t) => `${colunas(SCHEMA, t)}\n${restricoes(SCHEMA, t)}\n${indices(SCHEMA, t)}`).join("\n") + dados();
    const r = retrato();
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]);
    expect(retrato()).toBe(r);
  });

  it("apagar o usuário só esvazia quem fez; apagar a despesa leva os eventos dela", () => {
    sql(`DELETE FROM usuarios WHERE id = 'u1'`);
    expect(sql(`SELECT coalesce(usuario_id, '-') FROM conta_pagar_eventos WHERE id = 'ev1'`)).toBe("-");
    sql(`DELETE FROM pagamentos_conta_pagar; DELETE FROM contas_pagar WHERE id = 'cp1'`);
    expect(sql(`SELECT count(*) FROM conta_pagar_eventos`)).toBe("0");
  });

  it("dá exatamente o que o Prisma espera (comparado com `prisma db push`)", () => {
    execFileSync("psql", [URL!, "-q", "-c", `CREATE SCHEMA ${PRISMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}` }, stdio: "pipe",
    });
    expect(colunas(SCHEMA, "conta_pagar_eventos")).toBe(colunas(PRISMA, "conta_pagar_eventos"));
    expect(restricoes(SCHEMA, "conta_pagar_eventos")).toBe(restricoes(PRISMA, "conta_pagar_eventos"));
    expect(indices(SCHEMA, "conta_pagar_eventos")).toBe(indices(PRISMA, "conta_pagar_eventos"));
    for (const [t, c, k] of [["contas_pagar", "criado_por_id ", "contas_pagar_criado_por_id_fkey "], ["pagamentos_conta_pagar", "usuario_id ", "pagamentos_conta_pagar_usuario_id_fkey "]]) {
      expect(linhaDe(colunas(SCHEMA, t), c)).toBe(linhaDe(colunas(PRISMA, t), c));
      expect(linhaDe(restricoes(SCHEMA, t), k)).toBe(linhaDe(restricoes(PRISMA, t), k));
    }
  });
});
