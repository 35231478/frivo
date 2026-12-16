/**
 * O SQL de DADOS do plano de categorias (prisma/sql/2027-05-17_plano_categorias_dados.sql), separado do aditivo
 * porque tem INSERT e UPDATE e só roda com o OK do Edione. Rodado de verdade num PostgreSQL descartável, depois do
 * aditivo, por cima de categorias e contas em uso:
 *  - INSERT: CONTRATO → a categoria ATIVA chamada exatamente "Contrato", a mais antiga; não troca o que já existe;
 *  - UPDATE: só o tipo das categorias sem tipo usadas de um lado só (receita ou despesa, as seis origens);
 *    usada nos dois lados, sem uso, grupo e categoria já classificada ficam iguais;
 *  - nenhuma conta muda, nenhum nome muda; idempotente.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-plano-categorias-dados
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ADITIVO = path.join(RAIZ, "prisma/sql/2027-05-17_plano_categorias.sql");
const DADOS = path.join(RAIZ, "prisma/sql/2027-05-17_plano_categorias_dados.sql");
const SCHEMA = `teste_pc_dados_${process.pid}`;

function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);

/** Produção hoje, reduzida ao que os dois arquivos tocam */
const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "categorias_financeiras" (
    "id" TEXT PRIMARY KEY,
    "empresa_id" TEXT NOT NULL REFERENCES "empresas" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "nome" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE "contas_receber" ("id" TEXT PRIMARY KEY, "categoria_id" TEXT, "valor" DECIMAL(12,2) NOT NULL);
  CREATE TABLE "contas_pagar" ("id" TEXT PRIMARY KEY, "categoria_id" TEXT, "valor" DECIMAL(12,2) NOT NULL);
  CREATE TABLE "contas_pagar_recorrencias" ("id" TEXT PRIMARY KEY, "categoria_id" TEXT);
  CREATE TABLE "notas_compra" ("id" TEXT PRIMARY KEY, "categoria_id" TEXT);
  CREATE TABLE "fornecedores" ("id" TEXT PRIMARY KEY, "categoria_padrao_id" TEXT);
  CREATE TABLE "configuracoes" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "despesas_campo_categorias" JSONB);
  INSERT INTO "empresas" VALUES ('e1', 'Clima Total'), ('e2', 'Frio Norte');
  INSERT INTO "categorias_financeiras" ("id", "empresa_id", "nome", "ativo", "criado_em") VALUES
    ('k1', 'e1', 'Contrato', true, '2026-01-10'),
    ('k0', 'e1', 'Contrato', true, '2026-01-05'),
    ('kx', 'e1', 'Contrato', false, '2025-12-01'),
    ('rec', 'e1', 'Serviços avulsos', true, '2026-01-01'),
    ('pag', 'e1', 'Aluguel', true, '2026-01-01'),
    ('rcr', 'e1', 'Internet', true, '2026-01-01'),
    ('nf', 'e1', 'Materiais', true, '2026-01-01'),
    ('frn', 'e1', 'Combustível', true, '2026-01-01'),
    ('map', 'e1', 'Alimentação', true, '2026-01-01'),
    ('dois', 'e1', 'Diversos', true, '2026-01-01'),
    ('nada', 'e1', 'Sem uso', true, '2026-01-01'),
    ('k2', 'e2', 'contrato', true, '2026-01-01'),
    ('m2', 'e2', 'Alimentação', true, '2026-01-01');
  INSERT INTO "contas_receber" VALUES ('cr1', 'k0', 1850.00), ('cr2', 'rec', 616.68), ('cr3', 'dois', 10.00);
  INSERT INTO "contas_pagar" VALUES ('cp1', 'pag', 2400.00), ('cp2', 'dois', 15.00);
  INSERT INTO "contas_pagar_recorrencias" VALUES ('r1', 'rcr');
  INSERT INTO "notas_compra" VALUES ('n1', 'nf');
  INSERT INTO "fornecedores" VALUES ('f1', 'frn');
  -- o mapa da e1 aponta "map"; o da e2 é lixo (não é objeto) e não pode quebrar nada
  INSERT INTO "configuracoes" VALUES ('g1', 'e1', '{"ALIMENTACAO": "map"}'), ('g2', 'e2', '["m2"]');
`;

const linhas = (q: string) => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM (${q}) t`);
const tipos = () => linhas(`SELECT "id", coalesce("tipo", '-') FROM "categorias_financeiras"`);
const padroes = () => linhas(`SELECT "empresa_id", "operacao", "categoria_id" FROM "categorias_padrao"`);
const intocado = () => [
  linhas(`SELECT "id", "empresa_id", "nome", "ativo", "criado_em", "grupo", "grupo_id", "codigo" FROM "categorias_financeiras"`),
  linhas(`SELECT * FROM "contas_receber"`), linhas(`SELECT * FROM "contas_pagar"`),
].join("\n");

describe.skipIf(!URL)("SQL de dados: plano de categorias (PostgreSQL real)", () => {
  let antes = "";

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    sql(BASE);
    psql(["-f", ADITIVO]);
    // Um grupo e uma categoria já classificada na tela: o UPDATE não mexe nelas
    sql(`INSERT INTO "categorias_financeiras" ("id", "empresa_id", "nome", "tipo", "grupo", "codigo") VALUES ('g', 'e1', 'Receitas', 'RECEITA', true, '3.01')`);
    sql(`INSERT INTO "categorias_financeiras" ("id", "empresa_id", "nome", "tipo") VALUES ('ja', 'e1', 'Já classificada', 'DESPESA')`);
    sql(`INSERT INTO "contas_receber" VALUES ('cr4', 'ja', 5.00)`);
    antes = intocado();
    psql(["-f", DADOS]);
  }, 120_000);

  afterAll(() => {
    if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("INSERT: CONTRATO → a 'Contrato' ATIVA mais antiga; nome com outra grafia não casa", () => {
    // e1: k0 (a mais antiga ativa; kx é mais antiga mas inativa). e2: 'contrato' minúsculo não casa (nome exato).
    expect(padroes()).toBe("(e1,CONTRATO,k0)");
  });

  it("UPDATE: só o tipo, pelo uso, das categorias sem tipo usadas de um lado só", () => {
    expect(tipos()).toBe([
      "(dois,-)", // usada nos dois lados: decide na tela
      "(frn,DESPESA)", // fornecedor com categoria padrão
      "(g,RECEITA)", // grupo: igual
      "(ja,DESPESA)", // já classificada: igual, mesmo com conta a receber
      "(k0,RECEITA)", "(k1,-)", "(k2,-)", "(kx,-)",
      "(m2,-)", // o mapa da e2 não é objeto: sem uso
      "(map,DESPESA)", // mapa das despesas de campo
      "(nada,-)",
      "(nf,DESPESA)", "(pag,DESPESA)", "(rcr,DESPESA)", "(rec,RECEITA)",
    ].join(";"));
  });

  it("nenhum nome, grupo ou conta muda", () => {
    expect(intocado()).toBe(antes);
  });

  it("é idempotente e não troca o que alguém configurou ou classificou depois", () => {
    sql(`UPDATE "categorias_padrao" SET "categoria_id" = 'k1' WHERE "empresa_id" = 'e1'`);
    sql(`UPDATE "categorias_financeiras" SET "tipo" = 'RECEITA' WHERE "id" = 'dois'`);
    const agora = [padroes(), tipos(), intocado()].join("\n");
    psql(["-f", DADOS]);
    psql(["-f", DADOS]);
    expect([padroes(), tipos(), intocado()].join("\n")).toBe(agora);
  });
});
