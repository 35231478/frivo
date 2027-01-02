/**
 * ORÇAMENTOS 18e: o SQL de produção (prisma/sql/2027-05-31_orcamento_marcadores_contratante.sql) rodado de verdade num
 * PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem a tabela e a coluna novas):
 *  - só aditivo (leitura do arquivo);
 *  - idempotente (roda duas vezes; o que foi gravado entre uma rodada e outra continua lá);
 *  - o orçamento que já existe fica sem contratante e sem marcador; nada mais muda na linha;
 *  - apagar o contratante só limpa o campo; apagar o orçamento ou o marcador leva o vínculo junto;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-orcamento-marcadores
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-05-31_orcamento_marcadores_contratante.sql");
const SCHEMA = `teste_sql_marc_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL de produção 18e: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, DROP, TRUNCATE, INSERT, enum ou mudança de coluna existente", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    // "ON DELETE/UPDATE CASCADE" e "ON DELETE SET NULL" são regras das FKs novas, não um DELETE ou UPDATE
    expect(corpo.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL)/g, "")).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|RENAME|INSERT)\b/i);
  });
  it("só cria o que é novo, sempre com IF NOT EXISTS", () => {
    expect(corpo).toContain(`ALTER TABLE "orcamentos" ADD COLUMN IF NOT EXISTS "contratante_id" TEXT;`);
    expect(corpo).toMatch(/CREATE TABLE IF NOT EXISTS "orcamento_marcador_vinculos"/);
    expect(corpo).toMatch(/CREATE INDEX IF NOT EXISTS "orcamentos_contratante_id_idx"/);
    for (const fk of ["orcamentos_contratante_id_fkey", "orcamento_marcador_vinculos_orcamento_id_fkey", "orcamento_marcador_vinculos_marcador_id_fkey", "orcamento_marcador_vinculos_empresa_id_fkey"]) {
      expect(corpo).toContain(`IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = '${fk}'`);
    }
  });
  it("o schema do Prisma aponta para a mesma tabela e coluna", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/contratanteId\s+String\?\s+@map\("contratante_id"\)/);
    expect(schema).toMatch(/model OrcamentoMarcadorVinculo \{[\s\S]*?@@map\("orcamento_marcador_vinculos"\)/);
  });
});

describe.skipIf(!URL)("SQL de produção 18e: marcadores e contratante do orçamento (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem o que este SQL cria
    sql(`DROP TABLE orcamento_marcador_vinculos; ALTER TABLE orcamentos DROP COLUMN contratante_id;`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO usuarios (id, empresa_id, nome, email, senha, atualizado_em) VALUES ('u1', 'e1', 'Ana (fictícia)', 'ana@ficticio.test', 'x', now());
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, atualizado_em) VALUES ('c1', 'e1', 'Condomínio Teste (fictício)', '11.222.333/0001-81', now());
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, atualizado_em) VALUES ('c2', 'e1', 'Administradora Teste (fictícia)', '45.997.418/0001-53', now());
      INSERT INTO os_marcadores (id, empresa_id, nome, cor) VALUES ('m1', 'e1', 'Urgente', '#dc2626');
      INSERT INTO orcamentos (id, empresa_id, codigo, nome, cliente_id, criado_por_id, total_geral, token_publico, atualizado_em)
        VALUES ('o1', 'e1', 'ORC-1', 'Instalação (fictícia)', 'c1', 'u1', 1234.56, 'tok-1', now());
    `);
    rodar();
    sql(`UPDATE orcamentos SET contratante_id = 'c2' WHERE id = 'o1';
         INSERT INTO orcamento_marcador_vinculos (orcamento_id, marcador_id, empresa_id) VALUES ('o1', 'm1', 'e1');`);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("rodar de novo não apaga o contratante nem o marcador gravados; o total não muda", () => {
    expect(sql(`SELECT contratante_id || ' ' || total_geral FROM orcamentos WHERE id = 'o1'`)).toBe("c2 1234.56");
    expect(sql(`SELECT orcamento_id || ' ' || marcador_id FROM orcamento_marcador_vinculos`)).toBe("o1 m1");
  });

  it("apagar o contratante só limpa o campo; apagar o marcador leva o vínculo", () => {
    sql(`DELETE FROM clientes WHERE id = 'c2';`);
    expect(sql(`SELECT coalesce(contratante_id, 'vazio') FROM orcamentos WHERE id = 'o1'`)).toBe("vazio");
    sql(`DELETE FROM os_marcadores WHERE id = 'm1';`);
    expect(sql(`SELECT count(*) FROM orcamento_marcador_vinculos`)).toBe("0");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
