/**
 * DESPESA DE CAMPO PAGA PELA EMPRESA (decisão de 12/12): o SQL de produção
 * (prisma/sql/2027-06-02_despesa_campo_paga_pela_empresa.sql) rodado de verdade num PostgreSQL descartável, a partir do
 * banco como ele está HOJE (o Prisma atual sem as duas colunas novas):
 *  - só aditivo (leitura do arquivo);
 *  - idempotente (roda duas vezes; o que foi gravado entre uma rodada e outra continua lá);
 *  - a despesa que já existe fica com os dois campos vazios, e nada mais muda nela;
 *  - apagar a conta financeira deixa a despesa sem a conta (ON DELETE SET NULL), sem apagar a despesa;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_teste" npx vitest run tests/unit/sql-despesa-campo-paga-pela-empresa
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-02_despesa_campo_paga_pela_empresa.sql");
const SCHEMA = `teste_sql_desp_emp_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL de produção da despesa paga pela empresa: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, DROP, TRUNCATE, INSERT, enum ou mudança de coluna existente", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    // "ON DELETE SET NULL / ON UPDATE CASCADE" é a regra da FK nova, não um DELETE ou UPDATE
    expect(corpo.replace(/ON DELETE SET NULL/g, "").replace(/ON UPDATE CASCADE/g, "")).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|RENAME|INSERT)\b/i);
  });
  it("só cria o que é novo, sempre com IF NOT EXISTS", () => {
    expect(corpo).toContain(`ALTER TABLE "despesas_campo" ADD COLUMN IF NOT EXISTS "pagamento_meio" TEXT;`);
    expect(corpo).toContain(`ALTER TABLE "despesas_campo" ADD COLUMN IF NOT EXISTS "conta_bancaria_id" TEXT;`);
    expect(corpo).toMatch(/CREATE INDEX IF NOT EXISTS "despesas_campo_conta_bancaria_id_idx"/);
    expect(corpo).toMatch(/IF NOT EXISTS \(SELECT 1 FROM pg_constraint WHERE conname = 'despesas_campo_conta_bancaria_id_fkey'/);
  });
  it("o schema do Prisma aponta para as mesmas colunas", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/pagamentoMeio\s+String\?\s+@map\("pagamento_meio"\)/);
    expect(schema).toMatch(/contaBancariaId String\?\s+@map\("conta_bancaria_id"\)/);
  });
});

describe.skipIf(!URL)("SQL de produção da despesa paga pela empresa (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem o que este SQL cria
    sql(`ALTER TABLE despesas_campo DROP COLUMN pagamento_meio; ALTER TABLE despesas_campo DROP COLUMN conta_bancaria_id;`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO usuarios (id, empresa_id, nome, email, senha, atualizado_em) VALUES ('u1', 'e1', 'Ana (fictícia)', 'ana@ficticio.test', 'x', now());
      INSERT INTO tecnicos (id, empresa_id, nome, cpf, telefone, atualizado_em) VALUES ('t1', 'e1', 'Bruno (fictício)', '529.982.247-25', '31988880101', now());
      INSERT INTO despesas_campo (id, empresa_id, tecnico_id, usuario_id, categoria, valor, data, pagamento, status, client_id, atualizado_em)
        VALUES ('d1', 'e1', 't1', 'u1', 'COMBUSTIVEL', 150.00, '2026-12-01', 'EMPRESA', 'APROVADA', 'c-1', now());
      INSERT INTO contas_bancarias (id, empresa_id, nome, tipo, atualizado_em) VALUES ('cb1', 'e1', 'Visa (fictício)', 'CARTAO_CREDITO', now());
    `);
    rodar();
    sql(`INSERT INTO despesas_campo (id, empresa_id, tecnico_id, usuario_id, categoria, valor, data, pagamento, pagamento_meio, conta_bancaria_id, client_id, atualizado_em)
      VALUES ('d2', 'e1', 't1', 'u1', 'PEDAGIO', 12.50, '2026-12-02', 'EMPRESA', 'CARTAO', 'cb1', 'c-2', now());`);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("a despesa de antes fica com os campos vazios e o resto igual; rodar de novo não apaga o que foi gravado", () => {
    expect(sql(`SELECT coalesce(pagamento_meio, '-') || ' ' || coalesce(conta_bancaria_id, '-') || ' ' || status || ' ' || valor FROM despesas_campo WHERE id = 'd1'`)).toBe("- - APROVADA 150.00");
    expect(sql(`SELECT pagamento_meio || ' ' || conta_bancaria_id FROM despesas_campo WHERE id = 'd2'`)).toBe("CARTAO cb1");
  });

  it("apagar a conta financeira deixa a despesa sem a conta, sem apagar a despesa", () => {
    sql(`DELETE FROM contas_bancarias WHERE id = 'cb1';`);
    expect(sql(`SELECT coalesce(conta_bancaria_id, '-') || ' ' || pagamento_meio FROM despesas_campo WHERE id = 'd2'`)).toBe("- CARTAO");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
