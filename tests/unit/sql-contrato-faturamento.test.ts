/**
 * Contratos PR2 (faturamento como no CA): o SQL de produção (prisma/sql/2027-06-04_contrato_faturamento.sql) rodado de
 * verdade num PostgreSQL descartável, a partir do banco como ele está HOJE (sem as colunas novas):
 *  - só aditivo (leitura do arquivo): nenhum UPDATE/DELETE/DROP/INSERT;
 *  - os contratos existentes ficam com tudo vazio (= o comportamento de hoje) e nada mais muda;
 *  - idempotente; apagar a categoria, o centro de custo ou a conta só limpa a referência;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-contrato-faturamento
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-04_contrato_faturamento.sql");
const SCHEMA = `teste_sql_ct_fat_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);
const COLUNAS = ["categoria_id", "centro_custo_id", "conta_bancaria_id", "forma_pagamento", "primeiro_vencimento", "observacoes_pagamento", "observacao_nota"];

describe("SQL do faturamento do contrato: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, INSERT, DROP, enum novo ou mudança de coluna existente", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    const comandos = corpo.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL)/g, "");
    expect(comandos).not.toMatch(/\b(UPDATE|DELETE|INSERT|DROP|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|RENAME)\b/i);
  });
  it("só colunas novas em contratos (IF NOT EXISTS)", () => {
    const linhas = corpo.split("\n").filter((x) => /ALTER TABLE "contratos" ADD COLUMN/.test(x));
    expect(linhas).toHaveLength(COLUNAS.length);
    for (const l of linhas) expect(l).toMatch(/ADD COLUMN IF NOT EXISTS/);
  });
});

describe.skipIf(!URL)("SQL do faturamento do contrato (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem o que este SQL cria
    sql(`ALTER TABLE contratos ${COLUNAS.map((c) => `DROP COLUMN ${c}`).join(", ")};`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Clima Teste', '11111111000111', 'e1@ficticio.test', now());
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, atualizado_em) VALUES ('c1', 'e1', 'Cliente Fictício', '11222333000181', now());
      INSERT INTO contratos (id, empresa_id, cliente_id, numero, tipo, data_inicio, valor_mensal, atualizado_em)
        VALUES ('ct1', 'e1', 'c1', 'CT-1', 'MANUTENCAO_PREVENTIVA', '2026-01-01', 1500, now());
      INSERT INTO categorias_financeiras (id, empresa_id, nome, tipo) VALUES ('cat1', 'e1', 'Contratos', 'RECEITA');
    `);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("o contrato existente fica com tudo vazio (o comportamento de hoje) e o resto dele não muda", () => {
    expect(sql(`SELECT ${COLUNAS.map((c) => `coalesce(${c}::text, '-')`).join(" || '|' || ")} FROM contratos WHERE id = 'ct1'`))
      .toBe(COLUNAS.map(() => "-").join("|"));
    expect(sql(`SELECT valor_mensal || '|' || numero FROM contratos WHERE id = 'ct1'`)).toBe("1500.00|CT-1");
  });
  it("rodar de novo não muda nada; apagar a categoria só limpa a referência", () => {
    sql(`UPDATE contratos SET categoria_id = 'cat1', observacao_nota = 'Obs.' WHERE id = 'ct1'`);
    rodar();
    expect(sql(`SELECT categoria_id || '|' || observacao_nota FROM contratos WHERE id = 'ct1'`)).toBe("cat1|Obs.");
    sql(`DELETE FROM categorias_financeiras WHERE id = 'cat1'`);
    expect(sql(`SELECT coalesce(categoria_id, '-') FROM contratos WHERE id = 'ct1'`)).toBe("-");
  });
  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
