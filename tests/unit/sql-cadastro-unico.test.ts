/**
 * CADASTRO ÚNICO COM PERFIS (Frente F, item 5) — os dois SQL rodados de verdade num PostgreSQL descartável, por cima do
 * banco como está (clientes e fornecedores já cadastrados):
 *  - prisma/sql/2027-06-30_cadastro_unico_perfis.sql: só acrescenta (valor do enum, duas colunas no cliente, uma no
 *    fornecedor com índice único e chave); não muda nenhuma linha; é idempotente; dá o que o Prisma espera;
 *  - prisma/sql/2027-06-30_cadastro_unico_ligar_fornecedores_NAO_RODAR.sql: rodado como está, só LÊ (o SELECT mostra o
 *    que mudaria e o que fica de fora); o bloco do UPDATE (comentado) liga só o caso de um cliente só, mesma empresa,
 *    mesmos dígitos, e não mexe em mais nada.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-cadastro-unico
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 60_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ADITIVO = path.join(RAIZ, "prisma/sql/2027-06-30_cadastro_unico_perfis.sql");
const LIGAR = path.join(RAIZ, "prisma/sql/2027-06-30_cadastro_unico_ligar_fornecedores_NAO_RODAR.sql");
const SCHEMA = `teste_sql_cadunico_${process.pid}`;
const PRISMA = `teste_sql_cadunico_prisma_${process.pid}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

/** O banco hoje: empresas, clientes (com o enum do tipo de pessoa) e fornecedores */
const BASE = `
  CREATE TYPE "TipoPessoa" AS ENUM ('FISICA', 'JURIDICA');
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "clientes" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas"("id") ON DELETE CASCADE,
    "tipo_pessoa" "TipoPessoa" NOT NULL DEFAULT 'JURIDICA', "nome" TEXT NOT NULL, "cpf_cnpj" TEXT NOT NULL);
  CREATE TABLE "fornecedores" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas"("id") ON DELETE CASCADE,
    "nome" TEXT NOT NULL, "documento" TEXT, "ativo" BOOLEAN NOT NULL DEFAULT true);
  CREATE UNIQUE INDEX "fornecedores_empresa_id_documento_key" ON "fornecedores"("empresa_id", "documento");
  INSERT INTO "empresas" VALUES ('e1', 'Clima'), ('e2', 'Outra');
  INSERT INTO "clientes" ("id", "empresa_id", "nome", "cpf_cnpj") VALUES
    ('c1', 'e1', 'Peças Exemplo', '11.222.333/0001-81'),     -- um cliente só: liga ao f1
    ('c2', 'e1', 'Duplicado A', '45.723.174/0001-10'),       -- dois clientes com o mesmo documento: fica de fora
    ('c3', 'e1', 'Duplicado B', '45723174000110'),
    ('c4', 'e2', 'Outra empresa', '06.990.590/0001-23');     -- o fornecedor f4 é da e1: não liga
  INSERT INTO "fornecedores" ("id", "empresa_id", "nome", "documento") VALUES
    ('f1', 'e1', 'Peças Exemplo Ltda', '11222333000181'),
    ('f2', 'e1', 'Duplicado', '45723174000110'),
    ('f3', 'e1', 'Sem documento', NULL),
    ('f4', 'e1', 'Só na e1', '06990590000123');
`;
const colunas = (schema: string, tabela: string, nomes: string[]) => sql(`SELECT column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' AND column_name IN (${nomes.map((n) => `'${n}'`).join(",")}) ORDER BY column_name`);
const indice = (schema: string, nome: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND indexname = '${nome}'`);
const chave = (schema: string, nome: string) => sql(`SELECT replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conname = '${nome}'`);
const enumTipo = (schema: string) => sql(`SELECT string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder) FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = '${schema}' AND t.typname = 'TipoPessoa'`);
const linhas = (tabela: string, cols: string) => sql(`SELECT string_agg(${cols}, ';' ORDER BY "id") FROM "${tabela}"`);

describe.skipIf(!URL)("SQL do cadastro único (PostgreSQL real)", () => {
  let antes = { clientes: "", fornecedores: "" };
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    antes = { clientes: linhas("clientes", `"id" || '|' || "nome" || '|' || "cpf_cnpj"`), fornecedores: linhas("fornecedores", `"id" || '|' || "nome" || '|' || coalesce("documento", '-')`) };
    psql(["-f", ADITIVO]);
  }, 120_000);
  afterAll(() => {
    if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("acrescenta o tipo Estrangeira e as colunas novas com o padrão de hoje; nenhuma linha muda", () => {
    expect(enumTipo(SCHEMA)).toBe("FISICA,JURIDICA,ESTRANGEIRA");
    expect(linhas("clientes", `"id" || '|' || "perfil_transportadora" || '|' || coalesce("pais", '-')`)).toBe("c1|false|-;c2|false|-;c3|false|-;c4|false|-");
    expect(linhas("fornecedores", `"id" || '|' || coalesce("cliente_id", '-')`)).toBe("f1|-;f2|-;f3|-;f4|-");
    expect(linhas("clientes", `"id" || '|' || "nome" || '|' || "cpf_cnpj"`)).toBe(antes.clientes);
    expect(linhas("fornecedores", `"id" || '|' || "nome" || '|' || coalesce("documento", '-')`)).toBe(antes.fornecedores);
  });

  it("um fornecedor por cliente (índice único); apagar o cliente só desliga o fornecedor", () => {
    sql(`INSERT INTO "clientes" ("id", "empresa_id", "nome", "cpf_cnpj") VALUES ('cx', 'e1', 'Tmp', '1')`);
    sql(`INSERT INTO "fornecedores" ("id", "empresa_id", "nome", "cliente_id") VALUES ('fx', 'e1', 'Tmp', 'cx')`);
    expect(() => sql(`INSERT INTO "fornecedores" ("id", "empresa_id", "nome", "cliente_id") VALUES ('fy', 'e1', 'Tmp2', 'cx')`)).toThrow(/fornecedores_cliente_id_key/);
    sql(`DELETE FROM "clientes" WHERE "id" = 'cx'`);
    expect(sql(`SELECT coalesce("cliente_id", '-') FROM "fornecedores" WHERE "id" = 'fx'`)).toBe("-");
    sql(`DELETE FROM "fornecedores" WHERE "id" = 'fx'`);
  });

  it("é IDEMPOTENTE: rodar de novo três vezes não dá erro e não muda nada", () => {
    const retrato = () => [enumTipo(SCHEMA), colunas(SCHEMA, "clientes", ["perfil_transportadora", "pais"]), colunas(SCHEMA, "fornecedores", ["cliente_id"]), indice(SCHEMA, "fornecedores_cliente_id_key"), chave(SCHEMA, "fornecedores_cliente_id_fkey")].join("\n");
    const depois = retrato();
    for (let i = 0; i < 3; i++) psql(["-f", ADITIVO]);
    expect(retrato()).toBe(depois);
  });

  it("o aditivo só acrescenta: sem UPDATE, DELETE, INSERT, DROP ou mudança de coluna", () => {
    const fonte = fs.readFileSync(ADITIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(fonte).not.toMatch(/DROP |TRUNCATE|DELETE FROM|UPDATE "|ALTER COLUMN|RENAME|INSERT |CREATE TYPE/);
    expect(fonte.match(/ADD COLUMN IF NOT EXISTS/g)).toHaveLength(3);
    expect(fonte.match(/ADD VALUE IF NOT EXISTS 'ESTRANGEIRA'/g)).toHaveLength(1);
  });

  it("o arquivo de ligar, rodado como está, só LÊ: mostra o que liga e o que fica de fora, e nada muda", () => {
    const saida = psql(["-F", "|", "-f", LIGAR]);
    expect(saida.split("\n").sort()).toEqual([
      "e1|f1|Peças Exemplo Ltda|11222333000181|c1|Peças Exemplo|LIGA",
      "e1|f2|Duplicado|45723174000110|c2|Duplicado A|FICA DE FORA: mais de um cliente com este documento",
    ].sort());
    expect(linhas("fornecedores", `"id" || '|' || coalesce("cliente_id", '-')`)).toBe("f1|-;f2|-;f3|-;f4|-");
  });

  it("o bloco do UPDATE (descomentado) liga só o caso certo e não mexe em mais nada; rodar de novo não muda", () => {
    const fonte = fs.readFileSync(LIGAR, "utf8");
    const bloco = fonte.slice(fonte.indexOf("/* PASSO 2"), fonte.lastIndexOf("*/"));
    const update = bloco.slice(bloco.indexOf("BEGIN;"));
    psql(["-c", update]);
    expect(linhas("fornecedores", `"id" || '|' || coalesce("cliente_id", '-')`)).toBe("f1|c1;f2|-;f3|-;f4|-");
    expect(linhas("fornecedores", `"id" || '|' || "nome" || '|' || coalesce("documento", '-')`)).toBe(antes.fornecedores);
    psql(["-c", update]);
    expect(linhas("fornecedores", `"id" || '|' || coalesce("cliente_id", '-')`)).toBe("f1|c1;f2|-;f3|-;f4|-");
  });

  it("dá o que o Prisma espera (comparado com `prisma db push`) nas colunas, no índice, na chave e no enum", () => {
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    expect(colunas(SCHEMA, "clientes", ["perfil_transportadora", "pais"])).toBe(colunas(PRISMA, "clientes", ["perfil_transportadora", "pais"]));
    expect(colunas(SCHEMA, "fornecedores", ["cliente_id"])).toBe(colunas(PRISMA, "fornecedores", ["cliente_id"]));
    expect(indice(SCHEMA, "fornecedores_cliente_id_key")).toBe(indice(PRISMA, "fornecedores_cliente_id_key"));
    expect(chave(SCHEMA, "fornecedores_cliente_id_fkey")).toBe(chave(PRISMA, "fornecedores_cliente_id_fkey"));
    expect(enumTipo(SCHEMA)).toBe(enumTipo(PRISMA));
  });
});
