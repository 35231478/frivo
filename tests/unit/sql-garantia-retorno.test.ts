/**
 * Lote 8 — o SQL de produção (prisma/sql/2027-07-03_garantia_retorno.sql) rodado de verdade num PostgreSQL: schema
 * descartável com as três tabelas como estão HOJE (sem as colunas), roda o arquivo DUAS vezes e confere colunas,
 * padrões, a chave da OS original (SET NULL) e o índice. Só cria; nada existente muda.
 *   PG_TESTE_URL=postgresql://frivo:frivo@localhost:5432/frivo_qa npx vitest run tests/unit/sql-garantia-retorno
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-07-03_garantia_retorno.sql");
const CORTESIA = path.resolve(__dirname, "../../prisma/sql/2027-07-04_garantia_cortesia.sql");
const SCHEMA = `teste_sql_garantia_${process.pid}`;

function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` },
    encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => { psql(["-f", ARQUIVO]); psql(["-f", CORTESIA]); };

describe.skipIf(!URL)("SQL de produção: garantia e retorno (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`]);
    sql(`
      CREATE TABLE "configuracoes" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL);
      CREATE TABLE "ordens_servico" ("id" TEXT PRIMARY KEY, "numero" TEXT NOT NULL);
      CREATE TABLE "produtos" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
      INSERT INTO "configuracoes" VALUES ('cfg1', 'e1');
      INSERT INTO "ordens_servico" VALUES ('os1', 'OS-1'), ('os2', 'OS-2');
      INSERT INTO "produtos" VALUES ('p1', 'Compressor');
      CREATE TABLE "perfis_acesso" ("id" TEXT PRIMARY KEY, "tipo" TEXT NOT NULL, "permissoes" JSONB NOT NULL);
      INSERT INTO "perfis_acesso" VALUES
        ('adm', 'ADMINISTRADOR', '{"ordens": {"visualizar": true}}'),
        ('sup', 'SUPERVISOR', '{"ordens": {"visualizar": true, "garantiaCortesia": false}}'),
        ('sup2', 'SUPERVISOR', '{"ordens": {"editar": true}}'),
        ('tec', 'TECNICO', '{"ordens": {"visualizar": true}}'),
        ('vazio', 'ADMINISTRADOR', '{}');
    `);
    rodar();
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]); });

  const coluna = (tabela: string, nome: string) => sql(`SELECT data_type || '|' || is_nullable || '|' || COALESCE(column_default, '-') FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = '${tabela}' AND column_name = '${nome}'`);

  it("cria as colunas com os padrões; as linhas existentes ficam com 90 dias, sem garantia e sem meses", () => {
    expect(coluna("configuracoes", "garantia_servico_dias")).toBe("integer|NO|90");
    expect(coluna("ordens_servico", "em_garantia")).toBe("boolean|NO|false");
    expect(coluna("ordens_servico", "garantia_de_os_id")).toBe("text|YES|-");
    expect(coluna("produtos", "garantia_fabricante_meses")).toBe("integer|YES|-");
    expect(sql(`SELECT garantia_servico_dias FROM configuracoes`)).toBe("90");
    expect(sql(`SELECT string_agg(em_garantia::text || ':' || COALESCE(garantia_de_os_id, '-'), ',' ORDER BY id) FROM ordens_servico`)).toBe("false:-,false:-");
  });

  it("cortesia: cria a coluna do motivo e liga a permissão só nos perfis Administrador e Supervisor que não a têm", () => {
    expect(coluna("ordens_servico", "garantia_cortesia_motivo")).toBe("text|YES|-");
    expect(sql(`SELECT string_agg(id || ':' || COALESCE(permissoes->'ordens'->>'garantiaCortesia', '-'), ',' ORDER BY id) FROM perfis_acesso`))
      .toBe("adm:true,sup:false,sup2:true,tec:-,vazio:-");
    expect(sql(`SELECT permissoes->'ordens'->>'editar' FROM perfis_acesso WHERE id = 'sup2'`)).toBe("true");
  });

  it("a chave da OS original é uma só (rodar 2x não duplica), aceita só OS existente e vira vazio se a original for apagada", () => {
    expect(sql(`SELECT count(*) FROM pg_constraint WHERE conname = 'ordens_servico_garantia_de_os_id_fkey' AND connamespace = '${SCHEMA}'::regnamespace`)).toBe("1");
    expect(sql(`SELECT count(*) FROM pg_indexes WHERE schemaname = '${SCHEMA}' AND indexname = 'ordens_servico_garantia_de_os_id_idx'`)).toBe("1");
    sql(`UPDATE ordens_servico SET em_garantia = true, garantia_de_os_id = 'os1' WHERE id = 'os2'`);
    expect(() => sql(`UPDATE ordens_servico SET garantia_de_os_id = 'nao-existe' WHERE id = 'os2'`)).toThrow();
    sql(`DELETE FROM ordens_servico WHERE id = 'os1'`);
    expect(sql(`SELECT em_garantia::text || ':' || COALESCE(garantia_de_os_id, '-') FROM ordens_servico WHERE id = 'os2'`)).toBe("true:-");
  });
});
