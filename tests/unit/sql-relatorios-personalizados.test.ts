/**
 * Lacunas do Conta Azul (22/12): o SQL do relatório personalizado (prisma/sql/2027-06-30_relatorios_personalizados.sql)
 * rodado de verdade num PostgreSQL, TRÊS vezes, por cima de tabelas como as de hoje, com linhas fictícias:
 *  - "empresas" e "usuarios" ficam iguais (mesmas colunas e linhas);
 *  - "relatorios_personalizados" nasce vazia; apagar a pessoa só tira o criado_por_id; apagar a empresa apaga os dela;
 *  - o schema do Prisma cria EXATAMENTE as mesmas colunas, índices e chaves (o SQL não diverge do código).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/sql-relatorios-personalizados
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-30_relatorios_personalizados.sql");
const SCHEMA = `teste_sql_relpers_${process.pid}`;
const SCHEMA_PRISMA = `teste_sql_relpers_prisma_${process.pid}`;
const EXISTENTES = ["empresas", "usuarios"];
const NOVA = "relatorios_personalizados";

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
const conteudo = (t: string) => sql(`SELECT md5(COALESCE(string_agg(t::text, '|' ORDER BY t::text), '')) FROM "${t}" t`);

describe.skipIf(!URL)("SQL de produção: relatórios personalizados (PostgreSQL real)", () => {
  const antes: Record<string, { colunas: string; conteudo: string }> = {};

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `CREATE SCHEMA ${SCHEMA};`]);
    sql(`
      CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
      CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "nome" TEXT NOT NULL);
      INSERT INTO empresas VALUES ('e1', 'Empresa Fictícia'), ('e2', 'Outra Fictícia');
      INSERT INTO usuarios VALUES ('u1', 'e1', 'Ana'), ('u2', 'e1', 'Bruno');
    `);
    for (const t of EXISTENTES) antes[t] = { colunas: colunas(t), conteudo: conteudo(t) };
    rodar(); rodar(); rodar();
  });
  afterAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("as tabelas que já existiam ficam IGUAIS; a nova nasce vazia", () => {
    for (const t of EXISTENTES) expect({ t, ...antes[t] }).toEqual({ t, colunas: colunas(t), conteudo: conteudo(t) });
    expect(sql(`SELECT count(*) FROM ${NOVA}`)).toBe("0");
  });

  it("as chaves: apagar a pessoa só tira o criado_por_id; apagar a empresa apaga os relatórios dela", () => {
    sql(`INSERT INTO ${NOVA} (id, empresa_id, criado_por_id, nome, relatorio_id, url, atualizado_em) VALUES
      ('r1', 'e1', 'u1', 'DRE da obra', 'dre', '/financeiro/relatorios/dre?centro=c1', now()),
      ('r2', 'e2', NULL, 'Margem', 'margem', '/financeiro/relatorios/margem', now())`);
    expect(sql(`SELECT periodo_atual || ',' || (criado_em IS NOT NULL) FROM ${NOVA} WHERE id = 'r1'`)).toBe("true,true");
    sql(`DELETE FROM usuarios WHERE id = 'u1'`);
    expect(sql(`SELECT COALESCE(criado_por_id, 'NULL') FROM ${NOVA} WHERE id = 'r1'`)).toBe("NULL");
    sql(`DELETE FROM empresas WHERE id = 'e2'`);
    expect(sql(`SELECT string_agg(id, ',') FROM ${NOVA}`)).toBe("r1");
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
  }, 240_000);
});
