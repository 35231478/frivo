/**
 * Compras e estoque (Frente F) — o SQL de produção (prisma/sql/2027-06-29_compras_estoque_frente_f.sql) rodado de verdade
 * num PostgreSQL: schema descartável com as tabelas como estão HOJE (com dados), roda o arquivo DUAS vezes e confere as
 * colunas e tabelas novas, as chaves estrangeiras e que nenhuma linha existente mudou.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-compras-estoque-frente-f
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-06-29_compras_estoque_frente_f.sql");
const SCHEMA = `teste_frente_f_${process.pid}`;

function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` },
    encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);
const colunas = (tabela: string) => sql(`SELECT column_name FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = '${tabela}' ORDER BY 1`).split("\n");
const fks = () => sql(`SELECT conname FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${SCHEMA}' AND c.contype = 'f' ORDER BY 1`).split("\n");

describe("SQL de produção: Frente F (arquivo)", () => {
  const texto = readFileSync(ARQUIVO, "utf8");
  it("só cria: nenhum INSERT, UPDATE, DELETE, DROP ou TRUNCATE", () => {
    expect(texto).not.toMatch(/^\s*(INSERT|UPDATE|DELETE|DROP|TRUNCATE)\b/im);
  });
  it("toda coluna nova é IF NOT EXISTS e toda tabela e índice também", () => {
    expect(texto.match(/ADD COLUMN (?!IF NOT EXISTS)/g)).toBeNull();
    expect(texto.match(/CREATE TABLE (?!IF NOT EXISTS)/g)).toBeNull();
    expect(texto.match(/CREATE (UNIQUE )?INDEX (?!IF NOT EXISTS)/g)).toBeNull();
  });
});

describe.skipIf(!URL)("SQL de produção: Frente F (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`]);
    sql(`
      CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "fornecedores" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL);
      CREATE TABLE "tabelas_preco" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "nome" TEXT NOT NULL, "ativo" BOOLEAN NOT NULL DEFAULT true);
      CREATE TABLE "contratos" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "numero" TEXT NOT NULL);
      CREATE TABLE "produtos" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "nome" TEXT NOT NULL, "ativo" BOOLEAN NOT NULL DEFAULT true);
      CREATE TABLE "contagens_estoque" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "situacao" TEXT NOT NULL DEFAULT 'ABERTA');
      CREATE TABLE "estoque_transferencias" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "quantidade" DECIMAL(12,3) NOT NULL);
      CREATE TABLE "pedidos_compra_interno" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "numero" TEXT NOT NULL);
      CREATE TABLE "pedidos_compra_item" ("id" TEXT PRIMARY KEY, "pedido_id" TEXT NOT NULL REFERENCES "pedidos_compra_interno"("id") ON DELETE CASCADE, "descricao" TEXT NOT NULL);
      INSERT INTO "empresas" VALUES ('e1');
      INSERT INTO "fornecedores" VALUES ('f1', 'e1');
      INSERT INTO "tabelas_preco" VALUES ('t1', 'e1', 'Contrato Escola', true);
      INSERT INTO "contratos" VALUES ('c1', 'e1', 'CT-1');
      INSERT INTO "produtos" VALUES ('p1', 'e1', 'Gás R410A', true);
      INSERT INTO "contagens_estoque" VALUES ('cnt1', 'e1', 'APROVADA');
      INSERT INTO "estoque_transferencias" VALUES ('tr1', 'e1', 2);
      INSERT INTO "pedidos_compra_interno" VALUES ('pc1', 'e1', 'PC-1');
      INSERT INTO "pedidos_compra_item" VALUES ('pci1', 'pc1', 'Filtro');
    `);
    rodar();
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]); });

  it("item 1: regra, vigência e rascunho na tabela de preço; a tabela do contrato", () => {
    expect(colunas("tabelas_preco")).toEqual(expect.arrayContaining(["regra_percentual", "regra_aplica_em", "vigencia_inicio", "vigencia_fim", "rascunho"]));
    expect(colunas("contratos")).toContain("tabela_preco_id");
  });

  it("as linhas que já existiam continuam iguais (rascunho falso, tudo novo vazio)", () => {
    expect(sql(`SELECT "rascunho", "regra_percentual" IS NULL, "vigencia_inicio" IS NULL, "ativo" FROM "tabelas_preco" WHERE "id" = 't1'`)).toBe("f|t|t|t");
    expect(sql(`SELECT "tabela_preco_id" IS NULL FROM "contratos"`)).toBe("t");
    expect(sql(`SELECT "produto_pai_id" IS NULL, "variacao_atributos" IS NULL, "variacao_valores" IS NULL FROM "produtos"`)).toBe("t|t|t");
    expect(sql(`SELECT "origem" IS NULL, "situacao" FROM "contagens_estoque"`)).toBe("t|APROVADA");
    expect(sql(`SELECT "origem" IS NULL, "observacao" IS NULL, "quantidade" FROM "estoque_transferencias"`)).toBe("t|t|2.000");
    expect(sql(`SELECT "recorrencia_id" IS NULL FROM "pedidos_compra_interno"`)).toBe("t");
  });

  it("item 3: as tabelas da cotação e do pedido recorrente, com as chaves únicas", () => {
    expect(colunas("cotacoes_compra")).toEqual(expect.arrayContaining(["pedido_id", "fornecedor_id", "token_publico", "situacao"]));
    expect(colunas("cotacao_compra_precos")).toEqual(expect.arrayContaining(["cotacao_id", "pedido_item_id", "valor_unitario", "disponivel"]));
    expect(colunas("pedidos_compra_recorrencia")).toEqual(expect.arrayContaining(["frequencia", "intervalo", "proxima_em", "fim_em", "ativo"]));
    expect(colunas("pedidos_compra_recorrencia_itens")).toEqual(expect.arrayContaining(["recorrencia_id", "produto_id", "quantidade"]));
    sql(`INSERT INTO "cotacoes_compra" ("id", "empresa_id", "pedido_id", "fornecedor_id", "token_publico", "atualizado_em") VALUES ('q1', 'e1', 'pc1', 'f1', 'tok1', now())`);
    expect(() => sql(`INSERT INTO "cotacoes_compra" ("id", "empresa_id", "pedido_id", "fornecedor_id", "token_publico", "atualizado_em") VALUES ('q2', 'e1', 'pc1', 'f1', 'tok2', now())`)).toThrow();
  });

  it("itens 4 e 6: o reajuste de preço dos produtos e a variação apontando para o produto principal", () => {
    expect(colunas("produto_reajustes_preco")).toEqual(expect.arrayContaining(["tipo", "valor", "itens", "desfeito_em"]));
    sql(`INSERT INTO "produtos" ("id", "empresa_id", "nome", "produto_pai_id") VALUES ('p2', 'e1', 'Gás R410A 5 kg', 'p1')`);
    expect(() => sql(`INSERT INTO "produtos" ("id", "empresa_id", "nome", "produto_pai_id") VALUES ('p3', 'e1', 'X', 'nao-existe')`)).toThrow();
  });

  it("cria as chaves estrangeiras uma vez só (rodou 2x)", () => {
    const nomes = fks();
    for (const n of ["contratos_tabela_preco_id_fkey", "produtos_produto_pai_id_fkey", "pedidos_compra_interno_recorrencia_id_fkey", "cotacoes_compra_pedido_id_fkey", "cotacao_compra_precos_pedido_item_id_fkey", "pedidos_compra_recorrencia_itens_recorrencia_id_fkey", "produto_reajustes_preco_empresa_id_fkey"])
      expect(nomes.filter((x) => x === n)).toHaveLength(1);
  });
});
