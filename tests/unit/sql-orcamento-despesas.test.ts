/**
 * ORÇAMENTOS 18c: o SQL de produção (prisma/sql/2027-05-31_orcamento_despesas.sql) rodado de verdade num PostgreSQL
 * descartável, a partir do banco como ele está HOJE (o Prisma atual sem a tabela e a coluna novas):
 *  - só aditivo (leitura do arquivo);
 *  - idempotente (roda duas vezes; a despesa gravada entre uma rodada e outra continua lá);
 *  - o orçamento que já existe fica com zero despesa e o mesmo total; nada mais muda na linha;
 *  - apagar o orçamento leva as despesas junto (FK em cascata);
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-orcamento-despesas
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-05-31_orcamento_despesas.sql");
const SCHEMA = `teste_sql_desp_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL de produção 18c: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, DROP, TRUNCATE, INSERT, enum ou mudança de coluna existente", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    // "ON DELETE/UPDATE CASCADE" é a regra da FK nova, não um DELETE ou UPDATE
    expect(corpo.replace(/ON (DELETE|UPDATE) CASCADE/g, "")).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|RENAME|INSERT)\b/i);
  });
  it("só cria o que é novo, sempre com IF NOT EXISTS", () => {
    expect(corpo).toContain(`ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "total_despesas" DECIMAL(12,2) NOT NULL DEFAULT 0;`);
    expect(corpo).toMatch(/CREATE TABLE IF NOT EXISTS "orcamento_despesas"/);
    expect(corpo).toMatch(/CREATE INDEX IF NOT EXISTS "orcamento_despesas_orcamento_id_idx"/);
    expect(corpo).toMatch(/IF NOT EXISTS \(SELECT 1 FROM pg_constraint WHERE conname = 'orcamento_despesas_orcamento_id_fkey'/);
  });
  it("o schema do Prisma aponta para a mesma tabela e coluna", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/totalDespesas Decimal\s+@default\(0\) @map\("total_despesas"\) @db\.Decimal\(12, 2\)/);
    expect(schema).toMatch(/model OrcamentoDespesa \{[\s\S]*?@@map\("orcamento_despesas"\)/);
  });
});

describe.skipIf(!URL)("SQL de produção 18c: despesas do orçamento (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem o que este SQL cria
    sql(`DROP TABLE orcamento_despesas; ALTER TABLE orcamentos DROP COLUMN total_despesas;`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO usuarios (id, empresa_id, nome, email, senha, atualizado_em) VALUES ('u1', 'e1', 'Ana (fictícia)', 'ana@ficticio.test', 'x', now());
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, atualizado_em) VALUES ('c1', 'e1', 'Cliente Teste (fictício)', '11.222.333/0001-81', now());
      INSERT INTO orcamentos (id, empresa_id, codigo, nome, cliente_id, criado_por_id, total_geral, token_publico, atualizado_em)
        VALUES ('o1', 'e1', 'ORC-1', 'Instalação (fictícia)', 'c1', 'u1', 1234.56, 'tok-1', now());
    `);
    rodar();
    sql(`INSERT INTO orcamento_despesas (id, orcamento_id, descricao, quantidade, valor_unitario, valor_total) VALUES ('d1', 'o1', 'Pedágio', 2, 10, 20);`);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("o orçamento de antes fica com zero despesa e o mesmo total; rodar de novo não apaga a despesa gravada", () => {
    expect(sql(`SELECT total_despesas || ' ' || total_geral FROM orcamentos WHERE id = 'o1'`)).toBe("0.00 1234.56");
    expect(sql(`SELECT descricao || ' ' || quantidade || ' ' || valor_total || ' ' || ordem FROM orcamento_despesas`)).toBe("Pedágio 2.00 20.00 0");
  });

  it("apagar o orçamento leva as despesas junto", () => {
    sql(`DELETE FROM orcamentos WHERE id = 'o1';`);
    expect(sql(`SELECT count(*) FROM orcamento_despesas`)).toBe("0");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    // A coluna do frete veio depois, no SQL dela
    psql(["-f", path.join(RAIZ, "prisma/sql/2027-07-08_orcamento_frete.sql")]);
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
