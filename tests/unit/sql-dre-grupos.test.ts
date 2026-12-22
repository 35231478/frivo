/**
 * DRE gerencial (lacunas do Conta Azul, 22/12): o SQL dos grupos da DRE (prisma/sql/2027-07-01_dre_grupos.sql) rodado
 * de verdade num PostgreSQL, TRÊS vezes, por cima de tabelas como as de hoje, com linhas fictícias:
 *  - "empresas" fica igual; "categorias_financeiras" ganha só a coluna dre_grupo_id, vazia, e as linhas não mudam;
 *  - "dre_grupos" nasce vazia; apagar o grupo só limpa dre_grupo_id; apagar a empresa apaga os grupos dela;
 *  - o schema do Prisma cria EXATAMENTE as mesmas colunas, índices e chaves (o SQL não diverge do código).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/sql-dre-grupos
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-01_dre_grupos.sql");
const SCHEMA = `teste_sql_dregrupos_${process.pid}`;
const SCHEMA_PRISMA = `teste_sql_dregrupos_prisma_${process.pid}`;
const NOVA = "dre_grupos";
const CATS = "categorias_financeiras";

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` },
    encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const rodar = () => psql(["-f", ARQUIVO]);
const colunas = (t: string, schema = SCHEMA) => sql(`SELECT string_agg(column_name || ':' || data_type || ':' || COALESCE(character_maximum_length::text, '') || ':' || is_nullable || ':' || COALESCE(column_default, ''), ',' ORDER BY column_name) FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}'`, schema);
const indices = (t: string, schema = SCHEMA) => sql(`SELECT string_agg(regexp_replace(indexdef, ' ON ${schema}\\.', ' ON '), E'\\n' ORDER BY indexname) FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}'`, schema);
const fks = (t: string, schema = SCHEMA) => sql(`SELECT string_agg(conname || '=' || pg_get_constraintdef(oid), E'\\n' ORDER BY conname) FROM pg_constraint WHERE contype = 'f' AND conrelid = to_regclass('${schema}."${t}"')`, schema);
const conteudo = (t: string, cols = "*") => sql(`SELECT md5(COALESCE(string_agg(t::text, '|' ORDER BY t::text), '')) FROM (SELECT ${cols} FROM "${t}") t`);

describe.skipIf(!URL)("SQL de produção: grupos da DRE (PostgreSQL real)", () => {
  let empresas = "", cats = "", colsCats = "";

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `CREATE SCHEMA ${SCHEMA};`]);
    sql(`
      CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
      CREATE TABLE "${CATS}" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "nome" TEXT NOT NULL, "linha_dre" VARCHAR(30));
      INSERT INTO empresas VALUES ('e1', 'Empresa Fictícia'), ('e2', 'Outra Fictícia');
      INSERT INTO ${CATS} VALUES ('c1', 'e1', 'Salários', NULL), ('c2', 'e1', 'Pró-labore', 'DESPESAS_OPERACIONAIS'), ('c3', 'e2', 'Aluguel', NULL);
    `);
    empresas = conteudo("empresas"); cats = conteudo(CATS); colsCats = colunas(CATS);
    rodar(); rodar(); rodar();
  });
  afterAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("empresas fica igual; as categorias ganham só a coluna nova, vazia; a tabela nova nasce vazia", () => {
    expect(conteudo("empresas")).toBe(empresas);
    expect(conteudo(CATS, "id, empresa_id, nome, linha_dre")).toBe(cats);
    expect(colunas(CATS)).toBe(`${colsCats.split(",").concat("dre_grupo_id:text::YES:").sort().join(",")}`);
    expect(sql(`SELECT count(*) FROM ${CATS} WHERE dre_grupo_id IS NOT NULL`)).toBe("0");
    expect(sql(`SELECT count(*) FROM ${NOVA}`)).toBe("0");
  });

  it("as chaves: apagar o grupo só limpa a categoria; apagar a empresa apaga os grupos dela", () => {
    sql(`INSERT INTO ${NOVA} (id, empresa_id, secao, nome) VALUES ('g1', 'e1', 'DESPESAS_OPERACIONAIS', 'Pessoal'), ('g2', 'e2', 'CUSTOS', 'Obra')`);
    expect(sql(`SELECT ordem || ',' || (criado_em IS NOT NULL) FROM ${NOVA} WHERE id = 'g1'`)).toBe("0,true");
    sql(`UPDATE ${CATS} SET dre_grupo_id = 'g1' WHERE id IN ('c1', 'c2')`);
    sql(`DELETE FROM ${NOVA} WHERE id = 'g1'`);
    expect(sql(`SELECT string_agg(id || ':' || COALESCE(dre_grupo_id, 'NULL'), ',' ORDER BY id) FROM ${CATS}`)).toBe("c1:NULL,c2:NULL,c3:NULL");
    sql(`DELETE FROM ${CATS} WHERE empresa_id = 'e2'`);
    sql(`DELETE FROM empresas WHERE id = 'e2'`);
    expect(sql(`SELECT count(*) FROM ${NOVA}`)).toBe("0");
  });

  it("o schema do Prisma cria EXATAMENTE as mesmas colunas, índices e chaves", () => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_PRISMA} CASCADE;`, "-c", `CREATE SCHEMA ${SCHEMA_PRISMA};`]);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${SCHEMA_PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    expect(colunas(NOVA)).toBe(colunas(NOVA, SCHEMA_PRISMA));
    expect(indices(NOVA)).toBe(indices(NOVA, SCHEMA_PRISMA));
    expect(fks(NOVA)).toBe(fks(NOVA, SCHEMA_PRISMA));
    const coluna = (s: string) => colunas(CATS, s).split(",").find((c) => c.startsWith("dre_grupo_id:"));
    expect(coluna(SCHEMA)).toBe(coluna(SCHEMA_PRISMA));
    const fk = (s: string) => fks(CATS, s).split("\n").find((c) => c.startsWith("categorias_financeiras_dre_grupo_id_fkey"));
    expect(fk(SCHEMA)).toBe(fk(SCHEMA_PRISMA));
  }, 240_000);
});
