/**
 * Cobrança C3: o SQL de produção da régua por WhatsApp (prisma/sql/2027-06-28_regua_whatsapp.sql) rodado de verdade num
 * PostgreSQL descartável, por cima do banco de antes (o schema inteiro sem as 3 colunas novas), com dados gravados:
 *  - as colunas novas de "configuracoes" ficam IDÊNTICAS às do Prisma;
 *  - o WhatsApp da régua nasce DESLIGADO nas empresas que já existem, sem modelo escolhido; nenhum dado muda;
 *  - idempotente (3×); o arquivo só tem ADD COLUMN IF NOT EXISTS, em transação.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-regua-whatsapp
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-28_regua_whatsapp.sql");
const SCHEMA = `teste_regua_wa_sql_${process.pid}`;
const PRISMA = `teste_regua_wa_sql_prisma_${process.pid}`;
const COLUNAS = ["regua_whatsapp_ativo", "regua_whatsapp_modelo_antes_id", "regua_whatsapp_modelo_atraso_id"];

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
const colunasDe = (schema: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = 'configuracoes' AND column_name IN (${COLUNAS.map((n) => `'${n}'`).join(",")}) ORDER BY column_name`, schema);

describe("o arquivo é só aditivo", () => {
  const texto = readFileSync(ARQUIVO, "utf8");
  const comandos = texto.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("só ADD COLUMN IF NOT EXISTS, numa transação; nada de INSERT, UPDATE, DELETE, DROP", () => {
    expect(comandos).toMatch(/^\s*BEGIN;[\s\S]*COMMIT;\s*$/);
    expect(comandos).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP|TRUNCATE|CREATE)\b/i);
    const alters = comandos.split("\n").filter((x) => /^ALTER TABLE/.test(x));
    expect(alters).toHaveLength(3);
    for (const l of alters) expect(l, l).toMatch(/^ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS /);
    expect(texto).toContain(`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-28_regua_whatsapp.sql`);
  });
});

describe.skipIf(!URL)("SQL de produção: régua por WhatsApp (PostgreSQL real)", () => {
  let dadosAntes = "";
  const dados = () => sql(`SELECT string_agg(empresa_id || ' ' || orcamento_validade_dias || ' ' || regua_cobranca_ativa, ';' ORDER BY empresa_id) FROM configuracoes`);

  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    push(PRISMA);
    push(SCHEMA);
    // O banco de antes: sem as colunas novas, com empresas e configurações gravadas (uma com a régua do C2 ligada)
    sql(`ALTER TABLE configuracoes ${COLUNAS.map((c) => `DROP COLUMN "${c}"`).join(", ")}`);
    sql(`INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Alfa', '1', 'a@x', now()), ('e2', 'Beta', '2', 'b@x', now())`);
    sql(`INSERT INTO configuracoes (id, empresa_id, orcamento_validade_dias, regua_cobranca_ativa) VALUES ('c1', 'e1', 10, true), ('c2', 'e2', 15, false)`);
    dadosAntes = dados();
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]); // 3×: idempotente
  }, 240_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("as colunas ficam IDÊNTICAS às do Prisma (tipos, vazio e padrões)", () => {
    expect(colunasDe(SCHEMA)).toBe(colunasDe(PRISMA));
  });

  it("o WhatsApp da régua nasce desligado e sem modelo nas empresas de hoje (a do e-mail ligado inclusive)", () => {
    expect(sql(`SELECT string_agg(empresa_id || ' ' || regua_whatsapp_ativo || ' ' || coalesce(regua_whatsapp_modelo_antes_id, '-') || ' ' || coalesce(regua_whatsapp_modelo_atraso_id, '-'), ';' ORDER BY empresa_id) FROM configuracoes`))
      .toBe("e1 false - -;e2 false - -");
  });

  it("nenhum dado de antes muda", () => {
    expect(dados()).toBe(dadosAntes);
  });
});
