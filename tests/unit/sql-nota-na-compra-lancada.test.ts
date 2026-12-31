/**
 * Linha 641: o SQL de produção (prisma/sql/2027-07-22_nota_na_compra_lancada.sql) rodado de verdade num PostgreSQL
 * descartável, por cima do banco de antes: a coluna fica idêntica à do Prisma, a nota de hoje não muda e rodar de novo
 * não tem efeito.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-nota-na-compra-lancada
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-22_nota_na_compra_lancada.sql");
const SCHEMA = `teste_nota_compra_sql_${process.pid}`;
const psql = (...args: string[]) => execFileSync("psql", [URL!, "-w", "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();
const coluna = () => psql("-c", `SELECT data_type, is_nullable, column_default FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'notas_compra' AND column_name = 'lancada_pela_compra'`);

it("o arquivo é só aditivo, numa transação", () => {
  const comandos = readFileSync(ARQUIVO, "utf8").replace(/--.*$/gm, "").split(";").map((c) => c.trim()).filter(Boolean);
  expect(comandos).toEqual(["BEGIN", 'ALTER TABLE "notas_compra" ADD COLUMN IF NOT EXISTS "lancada_pela_compra" BOOLEAN NOT NULL DEFAULT false', "COMMIT"]);
});

describe.skipIf(!URL)("por cima do banco de antes (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${SCHEMA}` }, stdio: "pipe",
    });
  });
  afterAll(() => { psql("-c", `DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`); });

  it("cria a coluna igual à do Prisma, com falso nas notas de hoje, e rodar de novo não muda nada", () => {
    const doPrisma = coluna();
    expect(doPrisma).toBe("boolean|NO|false");
    psql("-c", 'ALTER TABLE notas_compra DROP COLUMN lancada_pela_compra');
    psql("-c", `INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Clima', '1', 'a@x.com', now());
      INSERT INTO fornecedores (id, empresa_id, nome, atualizado_em) VALUES ('f1', 'e1', 'Frigelar', now());
      INSERT INTO notas_compra (id, empresa_id, fornecedor_id, chave_acesso, numero, serie, data_emissao, valor_total, xml, emitente_nome, emitente_cnpj, atualizado_em, status)
        VALUES ('n1', 'e1', 'f1', '${"1".repeat(44)}', '10', '1', now(), 50, '<x/>', 'Frigelar', '1', now(), 'LANCADA')`);
    for (let i = 0; i < 3; i++) psql("-f", ARQUIVO);
    expect(coluna()).toBe(doPrisma);
    expect(psql("-c", "SELECT id, status, lancada_pela_compra FROM notas_compra")).toBe("n1|LANCADA|f");
  });
});
