/**
 * O schema de teste rápido (tests/unit/helpers/schema-rapido.ts) tem de dar EXATAMENTE o schema do `prisma db push`.
 * Aqui um schema é criado pelo push de verdade e outro pelo SQL, e o catálogo dos dois é comparado: tabelas, colunas
 * (tipo, nulidade, padrão), restrições (PK, FK, UNIQUE, CHECK, com a definição), índices e enums (com a ordem dos
 * valores). Se o schema.prisma ganhar algo que o SQL não reproduza, este teste cai e o atalho tem de ser revisto.
 */
import { afterAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import path from "node:path";
import {
  ARGS_PUSH, RAIZ, aplicarSchemaRapido, alvoDaUrl, ehPushDoSchemaPadrao, gerarSqlDoSchema,
} from "./helpers/schema-rapido";

const URL_PG = process.env.PG_TESTE_URL;
const PRISMA = path.join(RAIZ, "node_modules/.bin/prisma");

describe("schema rápido: só a chamada exata do push é trocada", () => {
  it("reconhece o push padrão dos testes e nada além dele", () => {
    expect(ehPushDoSchemaPadrao(PRISMA, ARGS_PUSH, { cwd: RAIZ })).toBe(true);
    expect(ehPushDoSchemaPadrao(PRISMA, [...ARGS_PUSH, "--accept-data-loss"], { cwd: RAIZ })).toBe(false);
    expect(ehPushDoSchemaPadrao(PRISMA, ["db", "push", "--skip-generate", "--schema", "/tmp/outro.prisma"], { cwd: RAIZ })).toBe(false);
    expect(ehPushDoSchemaPadrao("psql", ARGS_PUSH, { cwd: RAIZ })).toBe(false);
    expect(ehPushDoSchemaPadrao(PRISMA, ARGS_PUSH, { cwd: "/tmp" })).toBe(false);
    expect(ehPushDoSchemaPadrao(PRISMA, ARGS_PUSH, undefined)).toBe(false);
  });

  it("lê o schema da URL e tira a query que o psql recusa", () => {
    expect(alvoDaUrl("postgresql://ci:ci@localhost:5432/ci?schema=t_ab12&connection_limit=10"))
      .toEqual({ schema: "t_ab12", urlPsql: "postgresql://ci:ci@localhost:5432/ci" });
    expect(alvoDaUrl("postgresql://ci:ci@localhost:5432/ci")).toBeNull(); // sem schema: push de verdade
    expect(alvoDaUrl("postgresql://ci:ci@localhost/ci?schema=x;drop")).toBeNull(); // nome estranho: push de verdade
    expect(alvoDaUrl("mysql://a@b/c?schema=x")).toBeNull();
    expect(alvoDaUrl(undefined)).toBeNull();
  });
});

describe.skipIf(!URL_PG)("schema rápido: o mesmo schema do prisma db push (PostgreSQL real)", () => {
  const sufixo = randomUUID().replace(/-/g, "").slice(0, 10);
  const PUSH = `t_push_${sufixo}`, RAPIDO = `t_rapido_${sufixo}`;
  const psql = (sql: string) => execFileSync("psql", [URL_PG!, "-qAtX", "-F", "\t", "-c", sql], { encoding: "utf8", stdio: "pipe", maxBuffer: 64 * 1024 * 1024 });
  // o execFileSync original (o deste arquivo já é o trocado pelo setup): aqui o push TEM de ser o de verdade
  const execOriginal = globalThis.__frivoSchemaRapido?.original ?? execFileSync;

  afterAll(() => {
    // um esquema por transação (tests/unit/limpeza-esquemas.test.ts)
    psql(`DROP SCHEMA IF EXISTS ${PUSH} CASCADE;`);
    psql(`DROP SCHEMA IF EXISTS ${RAPIDO} CASCADE;`);
  });

  /** O catálogo do schema, com o nome dele trocado por SCH (as definições citam o schema). */
  function catalogo(schema: string): Record<string, string> {
    const q = (sql: string) => psql(sql).replaceAll(schema, "SCH").split("\n").filter(Boolean).sort().join("\n");
    return {
      tabelas: q(`SELECT table_name FROM information_schema.tables WHERE table_schema='${schema}'`),
      colunas: q(`SELECT table_name, column_name, data_type, udt_name, is_nullable, coalesce(column_default,''), coalesce(character_maximum_length::text,''), coalesce(numeric_precision::text,''), coalesce(numeric_scale::text,''), ordinal_position FROM information_schema.columns WHERE table_schema='${schema}'`),
      restricoes: q(`SELECT c.conrelid::regclass::text, c.conname, c.contype, pg_get_constraintdef(c.oid) FROM pg_constraint c JOIN pg_namespace n ON n.oid=c.connamespace WHERE n.nspname='${schema}'`),
      indices: q(`SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname='${schema}'`),
      enums: q(`SELECT t.typname, e.enumsortorder, e.enumlabel FROM pg_type t JOIN pg_enum e ON e.enumtypid=t.oid JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='${schema}'`),
      sequencias: q(`SELECT sequence_name, data_type, start_value, increment FROM information_schema.sequences WHERE sequence_schema='${schema}'`),
    };
  }

  it("cria pelo push e pelo SQL e compara o catálogo inteiro", () => {
    const base = URL_PG!.includes("?") ? "&" : "?";
    execOriginal(PRISMA, ARGS_PUSH, { cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL_PG}${base}schema=${PUSH}` }, stdio: "pipe" });

    const sql = gerarSqlDoSchema(execOriginal as typeof execFileSync);
    expect(sql, "o SQL do schema foi gerado").toBeTruthy();
    const alvo = alvoDaUrl(`${URL_PG}${base}schema=${RAPIDO}`)!;
    expect(aplicarSchemaRapido(alvo, sql!, execOriginal as typeof execFileSync)).toBe(true);

    const a = catalogo(PUSH), b = catalogo(RAPIDO);
    expect(a.tabelas.split("\n").length).toBeGreaterThan(100); // o schema inteiro, não um pedaço
    for (const k of Object.keys(a)) expect(b[k], k).toBe(a[k]);
  });

  it("num schema que já tem tabelas não aplica (o push de verdade decide a diferença)", () => {
    const sql = gerarSqlDoSchema(execOriginal as typeof execFileSync)!;
    expect(aplicarSchemaRapido(alvoDaUrl(`${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${PUSH}`)!, sql, execOriginal as typeof execFileSync)).toBe(false);
  });
});
