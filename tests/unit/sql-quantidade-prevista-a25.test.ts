/**
 * SEGUNDA RODADA, ITEM 7 (A25): o SQL de produção (prisma/sql/2027-04-27_quantidade_prevista_a25.sql) rodado de verdade num
 * PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem as duas colunas novas), com linhas:
 *  - só aditivo (leitura do arquivo);
 *  - idempotente (roda duas vezes; o que o sistema gravou entre uma rodada e outra não é desfeito);
 *  - a OS que já existe fica SEM previsto (nenhum aviso novo); a empresa que já existe começa com o padrão (ligado);
 *  - nada mais muda nas linhas que já existiam;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-quantidade-prevista-a25
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-27_quantidade_prevista_a25.sql");
const SCHEMA = `teste_sql_a25_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL de produção A25: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, DROP, TRUNCATE, INSERT, enum ou mudança de coluna existente", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    expect(corpo).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|RENAME|INSERT)\b/i);
  });
  it("exatamente as duas colunas novas (IF NOT EXISTS); a da OS sem padrão, a da configuração ligada", () => {
    const comandos = corpo.split("\n").filter((l) => l.trim() && !/^(BEGIN|COMMIT);$/.test(l.trim()));
    expect(comandos).toEqual([
      `ALTER TABLE "ordens_servico" ADD COLUMN IF NOT EXISTS "quantidade_prevista" INTEGER;`,
      `ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "os_previsto_do_orcamento" BOOLEAN NOT NULL DEFAULT true;`,
    ]);
  });
  it("o schema do Prisma aponta para as mesmas colunas", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/quantidadePrevista\s+Int\?\s+@map\("quantidade_prevista"\)/);
    expect(schema).toMatch(/osPrevistoDoOrcamento\s+Boolean @default\(true\) @map\("os_previsto_do_orcamento"\)/);
  });
});

describe.skipIf(!URL)("SQL de produção A25: previsto x vinculado (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem o que este SQL cria
    sql(`
      ALTER TABLE ordens_servico DROP COLUMN quantidade_prevista;
      ALTER TABLE configuracoes DROP COLUMN os_previsto_do_orcamento;
    `);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e2', 'Outra (fictícia)', '45.723.174/0002-00', 'e2@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id, os_exigir_foto) VALUES ('cfg1', 'e1', true), ('cfg2', 'e2', false);
      INSERT INTO usuarios (id, empresa_id, nome, email, senha, atualizado_em) VALUES ('u1', 'e1', 'Pessoa (fictícia)', 'u1@ficticio.test', 'x', now());
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, atualizado_em) VALUES ('c1', 'e1', 'Cliente (fictício)', '1', now());
      INSERT INTO ordens_servico (id, empresa_id, numero, cliente_id, criado_por_id, descricao, status, atualizado_em) VALUES ('os1', 'e1', 'OS-0001', 'c1', 'u1', 'Preventiva', 'CONCLUIDA', now());
    `);
    rodar();
    // entre uma rodada e outra o escritório informou o previsto de uma OS nova e a empresa desligou a chave
    sql(`
      INSERT INTO ordens_servico (id, empresa_id, numero, cliente_id, criado_por_id, descricao, quantidade_prevista, atualizado_em) VALUES ('os2', 'e1', 'OS-0002', 'c1', 'u1', 'Limpeza', 16, now());
      UPDATE configuracoes SET os_previsto_do_orcamento = false WHERE id = 'cfg2';
    `);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("a OS que já existia fica sem previsto e como estava; a gravada entre as rodadas continua com o dela", () => {
    expect(sql(`SELECT coalesce(quantidade_prevista::text, 'nulo') || ' ' || numero || ' ' || status || ' ' || descricao FROM ordens_servico WHERE id = 'os1'`)).toBe("nulo OS-0001 CONCLUIDA Preventiva");
    expect(sql(`SELECT quantidade_prevista FROM ordens_servico WHERE id = 'os2'`)).toBe("16");
  });
  it("a empresa que já existia começa com o padrão (ligado); o que ela tinha não muda; rodar de novo não volta a escolha", () => {
    expect(sql(`SELECT os_previsto_do_orcamento || ' ' || os_exigir_foto FROM configuracoes WHERE id = 'cfg1'`)).toBe("true true");
    expect(sql(`SELECT os_previsto_do_orcamento || ' ' || os_exigir_foto FROM configuracoes WHERE id = 'cfg2'`)).toBe("false false");
    expect(sql(`SELECT column_default || ' ' || is_nullable FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'configuracoes' AND column_name = 'os_previsto_do_orcamento'`)).toBe("true NO");
    expect(sql(`SELECT coalesce(column_default, 'sem padrão') || ' ' || is_nullable FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'ordens_servico' AND column_name = 'quantidade_prevista'`)).toBe("sem padrão YES");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
