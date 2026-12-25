/**
 * Formulários, modelo único (22/12), passo 1 — o SQL de produção (prisma/sql/2027-06-28_formularios_modelo_unico.sql)
 * rodado de verdade num PostgreSQL descartável, por cima do que já existe (formulário com pergunta, empresas, tipos,
 * atividades): só cria (nenhum INSERT, UPDATE nem DELETE); idempotente (roda 3×); o formulário que já existe fica
 * Público e não avaliado; as tabelas novas ficam IDÊNTICAS às do Prisma (comparadas com `prisma db push`).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-formularios-modelo-unico
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-28_formularios_modelo_unico.sql");
// Aplicado depois do de 28/06: unidade e faixa da medição em formulario_respostas (passo 6)
const FAIXA = path.join(RAIZ, "prisma/sql/2027-07-02_formularios_resposta_faixa.sql");
// Biblioteca de climatização: de que modelo o formulário foi importado
const BIBLIOTECA = path.join(RAIZ, "prisma/sql/2027-07-04_formularios_biblioteca.sql");
// Formulário por tipo de OS: a obrigação ao iniciar no vínculo, e quem e quando na resposta da atividade
const TIPO_OS = path.join(RAIZ, "prisma/sql/2027-07-19_formulario_tipo_os.sql");
const SCHEMA = `teste_sql_form_unico_${process.pid}`;
const PRISMA = `teste_sql_form_unico_prisma_${process.pid}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const TABELAS = ["formulario_condicoes", "formulario_vinculos", "formulario_historico", "formulario_preenchimentos", "formulario_respostas"];
const colunas = (schema: string, tabela: string, filtro = "") => sql(`SELECT string_agg(column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-'), ' | ' ORDER BY column_name)
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ${filtro}`, schema);
const indices = (schema: string, tabela: string) => sql(`SELECT string_agg(regexp_replace(indexdef, ' ON [^ ]+\\.', ' ON '), ' | ' ORDER BY indexname)
  FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${tabela}'`, schema);
const chaves = (schema: string, tabela: string) => sql(`SELECT string_agg(conname || ' ' || regexp_replace(pg_get_constraintdef(c.oid), '${schema}\\.', '', 'g'), ' | ' ORDER BY conname)
  FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace
  WHERE n.nspname = '${schema}' AND t.relname = '${tabela}' AND c.contype = 'f'`, schema);
const valoresEnum = (schema: string, tipo: string) => sql(`SELECT string_agg(e.enumlabel, ',' ORDER BY e.enumlabel) FROM pg_enum e
  JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = '${schema}' AND t.typname = '${tipo}'`, schema);

describe("SQL de produção: formulários, modelo único (texto)", () => {
  const texto = fs.readFileSync(ARQUIVO, "utf8").replace(/^--.*$/gm, "");
  it("só cria: nenhum INSERT, UPDATE, DELETE, DROP nem RENAME", () => {
    // "ON DELETE CASCADE" / "ON UPDATE CASCADE" das chaves estrangeiras não mexem em dado
    const semRegrasDeChave = texto.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL|RESTRICT)/g, "");
    expect(semRegrasDeChave).not.toMatch(/\b(INSERT|UPDATE|DELETE|DROP|RENAME|TRUNCATE)\b/i);
  });
  it("toda criação é protegida (IF NOT EXISTS ou duplicate_object)", () => {
    const comandos = texto.split(";").map((c) => c.trim()).filter((c) => /^(CREATE|ALTER)/.test(c));
    for (const c of comandos) expect(c, c.slice(0, 80)).toMatch(/IF NOT EXISTS/);
    expect((texto.match(/duplicate_object/g) ?? []).length).toBe((texto.match(/ADD CONSTRAINT/g) ?? []).length + 3);
  });
  it("o de 02/07 só acrescenta colunas, todas com IF NOT EXISTS", () => {
    const faixa = fs.readFileSync(FAIXA, "utf8").replace(/^--.*$/gm, "");
    const comandos = faixa.split(";").map((c) => c.trim()).filter(Boolean);
    expect(comandos).toHaveLength(3);
    for (const c of comandos) expect(c).toMatch(/^ALTER TABLE "formulario_respostas" ADD COLUMN IF NOT EXISTS "/);
  });
  it("o de 04/07 só acrescenta a coluna origem_biblioteca, com IF NOT EXISTS", () => {
    const comandos = fs.readFileSync(BIBLIOTECA, "utf8").replace(/^--.*$/gm, "").split(";").map((c) => c.trim()).filter(Boolean);
    expect(comandos).toEqual([`ALTER TABLE "formulario_templates" ADD COLUMN IF NOT EXISTS "origem_biblioteca" TEXT`]);
  });
  it("o de 19/07 só acrescenta colunas, todas com IF NOT EXISTS", () => {
    const comandos = fs.readFileSync(TIPO_OS, "utf8").replace(/^--.*$/gm, "").split(";").map((c) => c.trim()).filter((c) => c && !/^(BEGIN|COMMIT)$/.test(c));
    expect(comandos).toHaveLength(3);
    for (const c of comandos) expect(c).toMatch(/^ALTER TABLE "(formulario_vinculos|atividade_respostas)" ADD COLUMN IF NOT EXISTS "/);
  });
  it("o de 05/07 só acrescenta a coluna primeiro_por_id, com IF NOT EXISTS", () => {
    const texto = fs.readFileSync(path.join(RAIZ, "prisma/sql/2027-07-05_checklist_primeiro_autor.sql"), "utf8");
    expect(texto.replace(/^--.*$/gm, "").split(";").map((c) => c.trim()).filter(Boolean))
      .toEqual([`ALTER TABLE "checklist_respostas" ADD COLUMN IF NOT EXISTS "primeiro_por_id" TEXT`]);
  });
});

describe.skipIf(!URL)("SQL de produção: formulários, modelo único (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q",
      "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`]);
    // O que já existe em produção: um formulário com uma pergunta continua de pé
    sql(`CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY); CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "tipos_os" ("id" TEXT PRIMARY KEY); CREATE TABLE "tipos_equipamento_custom" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "atividades_os" ("id" TEXT PRIMARY KEY); CREATE TABLE "equipamentos" ("id" TEXT PRIMARY KEY);
      CREATE TABLE "veiculos" ("id" TEXT PRIMARY KEY); CREATE TABLE "atividade_respostas" ("id" TEXT PRIMARY KEY);
      CREATE TYPE "TipoCampo" AS ENUM ('TEXTO_CURTO','TEXTO_LONGO','NUMERO','SIM_NAO','MULTIPLA_ESCOLHA','DATA','FOTO','ASSINATURA');
      CREATE TABLE "formulario_templates" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "nome" TEXT NOT NULL);
      CREATE TABLE "formulario_campos" ("id" TEXT PRIMARY KEY, "formulario_id" TEXT NOT NULL, "label" TEXT NOT NULL, "tipo" "TipoCampo" NOT NULL);
      INSERT INTO "formulario_templates" VALUES ('f1', 'e1', 'Checklist Manutenção Preventiva');
      INSERT INTO "formulario_campos" VALUES ('c1', 'f1', 'Filtros limpos?', 'SIM_NAO');`);
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]); // 3×: idempotente
    for (let i = 0; i < 3; i++) psql(["-f", FAIXA]); // o de 02/07 por cima, também 3×
    for (let i = 0; i < 3; i++) psql(["-f", BIBLIOTECA]); // o de 04/07 também
    for (let i = 0; i < 3; i++) psql(["-f", TIPO_OS]); // o de 19/07 também
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  }, 240_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`]); });

  it.each(TABELAS)("a tabela %s fica IDÊNTICA à do Prisma: colunas, tipos, padrões, índices e chaves", (tabela) => {
    expect(colunas(SCHEMA, tabela)).not.toBe("");
    expect(colunas(SCHEMA, tabela)).toBe(colunas(PRISMA, tabela));
    expect(indices(SCHEMA, tabela)).toBe(indices(PRISMA, tabela));
    expect(chaves(SCHEMA, tabela)).toBe(chaves(PRISMA, tabela));
  });

  it("as colunas novas de atividade_respostas são as do Prisma", () => {
    const novas = "AND column_name IN ('respondido_em','respondido_por_id')";
    expect(colunas(SCHEMA, "atividade_respostas", novas)).toBe(colunas(PRISMA, "atividade_respostas", novas));
    expect(colunas(SCHEMA, "atividade_respostas", novas)).not.toBe("");
  });

  it("as colunas novas de formulario_templates e formulario_campos são as do Prisma", () => {
    const novasTpl = "AND column_name IN ('visibilidade','avaliado','arquivado_em','atualizado_em','origem_legado','origem_biblioteca')";
    const novasCampo = "AND column_name IN ('descricao','config','origem_legado')";
    expect(colunas(SCHEMA, "formulario_templates", novasTpl)).toBe(colunas(PRISMA, "formulario_templates", novasTpl));
    expect(colunas(SCHEMA, "formulario_campos", novasCampo)).toBe(colunas(PRISMA, "formulario_campos", novasCampo));
  });

  it("o enum TipoCampo ganha os 10 tipos novos e fica igual ao do Prisma; os enums novos também", () => {
    expect(valoresEnum(SCHEMA, "TipoCampo")).toBe(valoresEnum(PRISMA, "TipoCampo"));
    expect(valoresEnum(SCHEMA, "TipoCampo").split(",")).toHaveLength(18);
    for (const t of ["VisibilidadeFormulario", "OperadorCondicaoFormulario", "AlvoVinculoFormulario"]) {
      expect(valoresEnum(SCHEMA, t)).not.toBe("");
      expect(valoresEnum(SCHEMA, t)).toBe(valoresEnum(PRISMA, t));
    }
  });

  it("o formulário que já existia fica igual: Público, não avaliado, sem origem; a pergunta também", () => {
    expect(sql(`SELECT nome || '|' || visibilidade || '|' || avaliado || '|' || coalesce(origem_legado, origem_biblioteca, '-') || '|' || (arquivado_em IS NULL) FROM formulario_templates`))
      .toBe("Checklist Manutenção Preventiva|PUBLICO|false|-|true");
    expect(sql(`SELECT label || '|' || tipo || '|' || coalesce(descricao, '-') || '|' || coalesce(config::text, '-') FROM formulario_campos`))
      .toBe("Filtros limpos?|SIM_NAO|-|-");
  });
});
