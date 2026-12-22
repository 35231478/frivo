/**
 * Cobrança C2: o SQL de produção da régua de cobrança (prisma/sql/2027-06-27_regua_cobranca.sql) rodado de verdade num
 * PostgreSQL descartável, por cima do banco de antes (o schema inteiro sem o que o arquivo cria), com dados gravados:
 *  - as colunas novas de "configuracoes" e "clientes" e a tabela "cobranca_lembretes" ficam IDÊNTICAS às do Prisma;
 *  - a régua nasce DESLIGADA nas empresas que já existem; os clientes de hoje ficam na régua; nenhum dado muda;
 *  - idempotente (3×); o arquivo só tem ADD COLUMN / CREATE ... IF NOT EXISTS, em transação.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-regua-cobranca
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-27_regua_cobranca.sql");
const SCHEMA = `teste_regua_sql_${process.pid}`;
const PRISMA = `teste_regua_sql_prisma_${process.pid}`;
const TABELA = "cobranca_lembretes";
const COLUNAS = ["regua_cobranca_ativa", "regua_cobranca_dias", "regua_cobranca_max_envios"];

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
const colunasDe = (schema: string, tabela: string, nomes?: string[]) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ${nomes ? `AND column_name IN (${nomes.map((n) => `'${n}'`).join(",")})` : ""} ORDER BY column_name`, schema);
const indices = (schema: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${TABELA}' ORDER BY indexname`, schema);
const restricoes = (schema: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND c.conrelid = '${schema}.${TABELA}'::regclass ORDER BY conname`, schema);

describe("o arquivo é só aditivo", () => {
  const texto = readFileSync(ARQUIVO, "utf8");
  const comandos = texto.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("só ADD COLUMN / CREATE ... IF NOT EXISTS e as chaves protegidas, numa transação; nada de INSERT, UPDATE, DELETE, DROP", () => {
    expect(comandos).toMatch(/^\s*BEGIN;[\s\S]*COMMIT;\s*$/);
    expect(comandos.replace(/ON (DELETE|UPDATE) CASCADE/g, "")).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP|TRUNCATE)\b/i);
    for (const l of comandos.split("\n").filter((x) => /^(ALTER TABLE|CREATE)/.test(x))) expect(l, l).toMatch(/IF NOT EXISTS/);
    expect(comandos).toContain(`ADD COLUMN IF NOT EXISTS "regua_cobranca_ativa" BOOLEAN NOT NULL DEFAULT false;`);
    expect(texto).toContain(`psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-06-27_regua_cobranca.sql`);
  });
});

describe.skipIf(!URL)("SQL de produção: régua de cobrança (PostgreSQL real)", () => {
  let dadosAntes = "";
  const dados = () => sql(`SELECT string_agg(x, ';' ORDER BY x) FROM (
    SELECT 'cfg ' || empresa_id || ' ' || orcamento_validade_dias AS x FROM configuracoes
    UNION ALL SELECT 'cli ' || id || ' ' || nome || ' ' || email_receber_lembretes FROM clientes) t`);

  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    push(PRISMA);
    push(SCHEMA);
    // O banco de antes: sem a tabela e as colunas novas, com empresas, configurações e clientes gravados
    sql(`DROP TABLE "${TABELA}" CASCADE`);
    sql(`ALTER TABLE configuracoes ${COLUNAS.map((c) => `DROP COLUMN "${c}"`).join(", ")}; ALTER TABLE clientes DROP COLUMN "regua_cobranca_ativa"`);
    sql(`INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Alfa', '1', 'a@x', now()), ('e2', 'Beta', '2', 'b@x', now())`);
    sql(`INSERT INTO configuracoes (id, empresa_id, orcamento_validade_dias) VALUES ('c1', 'e1', 10), ('c2', 'e2', 15)`);
    sql(`INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, email_receber_lembretes, atualizado_em) VALUES ('k1', 'e1', 'Cliente A', '111', true, now()), ('k2', 'e2', 'Cliente B', '222', false, now())`);
    dadosAntes = dados();
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]); // 3×: idempotente
  }, 240_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("as colunas e a tabela ficam IDÊNTICAS às do Prisma (tipos, padrões, índices e chaves)", () => {
    expect(colunasDe(SCHEMA, "configuracoes", COLUNAS)).toBe(colunasDe(PRISMA, "configuracoes", COLUNAS));
    expect(colunasDe(SCHEMA, "clientes", ["regua_cobranca_ativa"])).toBe(colunasDe(PRISMA, "clientes", ["regua_cobranca_ativa"]));
    expect(colunasDe(SCHEMA, TABELA)).toBe(colunasDe(PRISMA, TABELA));
    expect(indices(SCHEMA)).toBe(indices(PRISMA));
    expect(restricoes(SCHEMA)).toBe(restricoes(PRISMA));
    expect(restricoes(SCHEMA)).toMatch(/cobranca_lembretes_conta_receber_id_fkey FOREIGN KEY \(conta_receber_id\) REFERENCES contas_receber\(id\) ON UPDATE CASCADE ON DELETE CASCADE/);
  });

  it("a régua nasce desligada nas empresas de hoje, com o padrão D-3, D0, D+3, D+7 e 4; os clientes ficam na régua", () => {
    expect(sql(`SELECT string_agg(empresa_id || ' ' || regua_cobranca_ativa || ' ' || regua_cobranca_dias::text || ' ' || regua_cobranca_max_envios, ';' ORDER BY empresa_id) FROM configuracoes`))
      .toBe("e1 false {-3,0,3,7} 4;e2 false {-3,0,3,7} 4");
    expect(sql(`SELECT string_agg(id || ' ' || regua_cobranca_ativa, ';' ORDER BY id) FROM clientes`)).toBe("k1 true;k2 true");
  });

  it("nenhum dado de antes muda", () => {
    expect(dados()).toBe(dadosAntes);
  });

  it("a chave única do lembrete vale", () => {
    sql(`INSERT INTO contas_receber (id, empresa_id, cliente_id, numero, descricao, valor, status, atualizado_em) VALUES ('cr1', 'e1', 'k1', 'R-1', 'X', 10, 'A_RECEBER', now())`);
    const ins = `INSERT INTO ${TABELA} (id, empresa_id, conta_receber_id, canal, etapa, chave, status, atualizado_em) VALUES ('l%', 'e1', 'cr1', 'EMAIL', 0, 'cr:cr1:EMAIL:0', 'ENVIADO', now())`;
    sql(ins.replace("%", "1"));
    expect(() => sql(ins.replace("%", "2"))).toThrow(/cobranca_lembretes_chave_key/);
  });
});
