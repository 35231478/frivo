/**
 * Leva campo 05/12 — T4 REGRAS: o SQL de produção (prisma/sql/2027-04-12_app_regras_os_simultaneas_material_padrao.sql)
 * rodado de verdade num PostgreSQL descartável: aditivo, idempotente, não mexe no que existe, as linhas que já existem
 * ficam com o padrão pedido e o resultado é EXATAMENTE o que o Prisma espera.
 * O item 23 (precisa de orçamento) usa as colunas do R5 (prisma/sql/2027-04-17_orcamento_pendencia.sql): o SQL do T4
 * não as define; os dois rodam em qualquer ordem (T4 → R5 e R5 → T4) e o resultado é o do Prisma.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/sql-app-regras-os-simultaneas-material-padrao
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-12_app_regras_os_simultaneas_material_padrao.sql");
const ARQUIVO_R5 = path.join(RAIZ, "prisma/sql/2027-04-17_orcamento_pendencia.sql");
const SCHEMA = `teste_t4_regras_${process.pid}`;
/** O R5 antes do T4 (a outra ordem possível em produção) */
const SCHEMA_R5 = `teste_t4_regras_r5_${process.pid}`;
const PRISMA = `teste_t4_regras_prisma_${process.pid}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const coluna = (schema: string, tabela: string, nome: string) => sql(`SELECT data_type || ':' || is_nullable || ':' || coalesce(column_default, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' AND column_name = '${nome}'`);
const fonte = () => fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
/** O banco como estava antes destes SQLs (só o que eles tocam ou referenciam) */
const BASE = `
  CREATE TABLE "configuracoes" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL UNIQUE);
  INSERT INTO "configuracoes" VALUES ('c1', 'e1'), ('c2', 'e2');
  CREATE TABLE "atividades_os" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "status" TEXT NOT NULL);
  INSERT INTO "atividades_os" VALUES ('a1', 'e1', 'EM_ANDAMENTO'), ('a2', 'e1', 'CONCLUIDA');
  CREATE TABLE "tipos_os" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "nome" TEXT NOT NULL);
  INSERT INTO "tipos_os" VALUES ('t1', 'e1', 'Vistoria');
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY);
  INSERT INTO "empresas" VALUES ('e1'), ('e2');
  CREATE TABLE "servicos" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL);
  INSERT INTO "servicos" VALUES ('s1', 'e1');
  CREATE TABLE "produtos" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL);
  INSERT INTO "produtos" VALUES ('p1', 'e1');
  CREATE TABLE "ordens_servico" ("id" TEXT PRIMARY KEY);
  CREATE TABLE "orcamentos" ("id" TEXT PRIMARY KEY);
  CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY);
`;
const ITEM_23: [string, string][] = [
  ["atividades_os", "precisa_orcamento"], ["atividades_os", "precisa_orcamento_obs"], ["atividades_os", "precisa_orcamento_em"], ["tipos_os", "pedir_orcamento"],
];

/** Colunas da tabela criadas por um SQL POSTERIOR ao do T4 (conferidas no teste daquele SQL) */
const COLUNAS_DE_DEPOIS = ["por"]; // A17: prisma/sql/2027-04-20_materiais_a17.sql (tests/unit/a17-sql)

describe.skipIf(!URL)("SQL de produção: T4 regras do app (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q",
      "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`,
      "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_R5} CASCADE; CREATE SCHEMA ${SCHEMA_R5};`,
      "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`]);
    sql(BASE);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª vez: idempotente
    sql(BASE, SCHEMA_R5);
    psql(["-f", ARQUIVO_R5], SCHEMA_R5);
    psql(["-f", ARQUIVO], SCHEMA_R5);
    psql(["-f", ARQUIVO], SCHEMA_R5);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  }, 180_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_R5} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`]); });

  it("item 18: a coluna da empresa é IDÊNTICA à do Prisma e as empresas que já existem ficam com 'MESMO_LOCAL'", () => {
    expect(coluna(SCHEMA, "configuracoes", "app_os_simultaneas")).toBe("text:NO:'MESMO_LOCAL'::text");
    expect(coluna(SCHEMA, "configuracoes", "app_os_simultaneas")).toBe(coluna(PRISMA, "configuracoes", "app_os_simultaneas"));
    expect(coluna(SCHEMA_R5, "configuracoes", "app_os_simultaneas")).toBe(coluna(PRISMA, "configuracoes", "app_os_simultaneas"));
    expect(sql(`SELECT string_agg("app_os_simultaneas", ',' ORDER BY "id") FROM "configuracoes"`)).toBe("MESMO_LOCAL,MESMO_LOCAL");
  });

  it("item 23: o SQL do T4 NÃO define as colunas do orçamento (são do R5); sozinho, não as cria", () => {
    expect(fonte()).not.toMatch(/precisa_orcamento|pedir_orcamento/);
    for (const [t, c] of ITEM_23) expect(coluna(SCHEMA, t, c), `${t}.${c}`).toBe("");
  });

  it("item 23: com o R5 antes ou depois do T4, as colunas são IDÊNTICAS às do Prisma e o que existe fica desmarcado", () => {
    // T4 → R5
    psql(["-f", ARQUIVO_R5]);
    for (const schema of [SCHEMA, SCHEMA_R5]) {
      for (const [t, c] of ITEM_23) expect(coluna(schema, t, c), `${schema} ${t}.${c}`).toBe(coluna(PRISMA, t, c));
      expect(sql(`SELECT string_agg("id" || ':' || "precisa_orcamento" || ':' || coalesce("precisa_orcamento_obs", '-') || ':' || coalesce("precisa_orcamento_em"::text, '-'), ',' ORDER BY "id") FROM "atividades_os"`, schema))
        .toBe("a1:false:-:-,a2:false:-:-");
      expect(sql(`SELECT coalesce("pedir_orcamento"::text, '-') FROM "tipos_os"`, schema)).toBe("-");
      // a coluna antiga do T4 não existe mais em lugar nenhum
      expect(coluna(schema, "tipos_os", "pedir_orcamento_ao_concluir")).toBe("");
    }
    expect(coluna(PRISMA, "tipos_os", "pedir_orcamento_ao_concluir")).toBe("");
  });

  it("item 16: a tabela nova nasce vazia, IDÊNTICA à do Prisma (colunas, índices e chaves), com empresa_id", () => {
    const colunas = (schema: string) => sql(`SELECT string_agg(column_name || ':' || data_type || ':' || is_nullable || ':' || coalesce(column_default, '-')
      || ':' || coalesce(numeric_precision::text, '-') || ':' || coalesce(numeric_scale::text, '-'), ',' ORDER BY column_name)
      FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = 'servico_materiais_equipamento'
      AND column_name NOT IN (${COLUNAS_DE_DEPOIS.map((c) => `'${c}'`).join(", ")})`);
    expect(colunas(SCHEMA)).toContain("empresa_id:text:NO:-");
    expect(colunas(SCHEMA)).toContain("quantidade:numeric:NO:-:12:3");
    expect(colunas(SCHEMA)).toContain("capacidade_min_btuh:integer:YES:-");
    expect(colunas(SCHEMA)).toBe(colunas(PRISMA));
    expect(colunas(SCHEMA_R5)).toBe(colunas(PRISMA));
    const indices = (schema: string) => sql(`SELECT string_agg(indexname || '=' || regexp_replace(indexdef, '${schema}\\.', '', 'g'), ' | ' ORDER BY indexname)
      FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = 'servico_materiais_equipamento'`);
    expect(indices(SCHEMA)).toBe(indices(PRISMA));
    const chaves = (schema: string) => sql(`SELECT string_agg(conname || '=' || regexp_replace(pg_get_constraintdef(oid), '${schema}\\.', '', 'g'), ' | ' ORDER BY conname)
      FROM pg_constraint WHERE conrelid = '${schema}.servico_materiais_equipamento'::regclass AND contype = 'f'`);
    expect(chaves(SCHEMA)).toBe(chaves(PRISMA));
    expect(chaves(SCHEMA)).toContain("servico_materiais_equipamento_empresa_id_fkey=FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON UPDATE CASCADE ON DELETE CASCADE");
    expect(sql(`SELECT count(*) FROM "servico_materiais_equipamento"`)).toBe("0");
    sql(`INSERT INTO "servico_materiais_equipamento" ("id", "empresa_id", "servico_id", "produto_id", "quantidade", "capacidade_min_btuh", "capacidade_max_btuh")
      VALUES ('m1', 'e1', 's1', 'p1', 0.5, 9000, 12000)`);
    expect(sql(`SELECT "quantidade" || ':' || "ordem" FROM "servico_materiais_equipamento"`)).toBe("0.500:0");
  });

  it("rodar de novo não desfaz o que a empresa configurou", () => {
    sql(`UPDATE "configuracoes" SET "app_os_simultaneas" = 'UMA' WHERE "id" = 'c1'`);
    psql(["-f", ARQUIVO]);
    expect(sql(`SELECT "app_os_simultaneas" FROM "configuracoes" WHERE "id" = 'c1'`)).toBe("UMA");
    expect(sql(`SELECT count(*) FROM "servico_materiais_equipamento"`)).toBe("1"); // a linha cadastrada fica
  });

  it("é só aditivo: numa transação, sem DROP/DELETE/UPDATE/TRUNCATE/ALTER COLUMN, sem enum", () => {
    // "ON DELETE/ON UPDATE CASCADE" das chaves estrangeiras da tabela nova não são comandos
    const f = fonte().replace(/ON (DELETE|UPDATE) CASCADE/g, "");
    expect(f).toMatch(/BEGIN;[\s\S]*COMMIT;/);
    expect(f).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|ALTER COLUMN|CREATE TYPE|ENUM)\b/i);
    for (const linha of f.split(";").map((l) => l.trim()).filter((l) => /^ALTER TABLE/i.test(l))) expect(linha).toMatch(/ADD COLUMN IF NOT EXISTS/);
    // A chave estrangeira só entra na tabela NOVA (e só se ainda não existe)
    for (const m of f.matchAll(/ALTER TABLE "([a-z_]+)" ADD CONSTRAINT/g)) expect(m[1]).toBe("servico_materiais_equipamento");
    expect(f).toMatch(/CREATE TABLE IF NOT EXISTS "servico_materiais_equipamento"/);
  });

  it("o schema do Prisma aponta para as mesmas colunas (o item 23 com as do R5; nada de pedir_orcamento_ao_concluir)", () => {
    const schema = fs.readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/appOsSimultaneas\s+String\s+@default\("MESMO_LOCAL"\)\s+@map\("app_os_simultaneas"\)/);
    expect(schema).toMatch(/precisaOrcamento\s+Boolean\s+@default\(false\)\s+@map\("precisa_orcamento"\)/);
    expect(schema).toMatch(/precisaOrcamentoEm\s+DateTime\?\s+@map\("precisa_orcamento_em"\)/);
    expect(schema).toMatch(/pedirOrcamento\s+Boolean\?\s+@map\("pedir_orcamento"\)/);
    expect(schema).not.toMatch(/pedirOrcamentoAoConcluir|pedir_orcamento_ao_concluir/);
    expect(schema).toMatch(/model ServicoMaterialEquipamento \{[\s\S]*?@@map\("servico_materiais_equipamento"\)/);
  });
});
