/**
 * Acesso e contador, PR 3 — o SQL do perfil pronto "Contador" (prisma/sql/2027-06-25_perfil_contador.sql, de produção,
 * antes do merge): só acrescenta 'CONTADOR' no fim do enum "TipoPerfilAcesso", idempotente; nenhum perfil muda; o enum
 * fica igual ao do Prisma.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-perfil-contador
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-25_perfil_contador.sql");
const SCHEMA = `teste_sql_perfil_contador_${process.pid}`;
const SCHEMA_PRISMA = `teste_sql_perfil_contador_prisma_${process.pid}`;
const semComentarios = (f: string) => readFileSync(f, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const valoresDoEnum = (schema = SCHEMA) => sql(`SELECT string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder) FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE t.typname = 'TipoPerfilAcesso' AND n.nspname = '${schema}'`, schema);

describe("SQL do perfil Contador: o que o arquivo faz (leitura)", () => {
  it("só acrescenta o valor do enum, dentro de BEGIN/COMMIT: nenhuma tabela, nenhum dado", () => {
    const corpo = semComentarios(ARQUIVO);
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    expect(corpo).toContain(`ALTER TYPE "TipoPerfilAcesso" ADD VALUE IF NOT EXISTS 'CONTADOR';`);
    expect(corpo).not.toMatch(/\b(CREATE|UPDATE|DELETE|INSERT|DROP|TRUNCATE|ALTER TABLE|RENAME)\b/i);
  });
  it("o Prisma tem o valor no fim do enum, como o ADD VALUE deixa", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    const bloco = schema.match(/enum TipoPerfilAcesso \{([^}]*)\}/)![1].split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("//"));
    expect(bloco.at(-1)).toBe("CONTADOR");
  });
});

describe.skipIf(!URL)("SQL do perfil Contador (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_PRISMA} CASCADE;`, "-c", `CREATE SCHEMA ${SCHEMA_PRISMA};`], { stdio: "pipe" });
    // produção HOJE: o enum com o Administrativo e sem o Contador, com perfis de vários tipos
    sql(`
      CREATE TYPE "TipoPerfilAcesso" AS ENUM ('ADMINISTRADOR', 'SUPERVISOR', 'FINANCEIRO', 'TECNICO', 'AUXILIAR', 'PERSONALIZADO', 'ADMINISTRATIVO');
      CREATE TABLE "perfis_acesso" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL, "tipo" "TipoPerfilAcesso" NOT NULL DEFAULT 'PERSONALIZADO');
      INSERT INTO perfis_acesso VALUES ('p1', 'Administrador', 'ADMINISTRADOR'), ('p2', 'Financeiro', 'FINANCEIRO'), ('p3', 'Contabilidade', 'PERSONALIZADO');
    `);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${SCHEMA_PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
  }, 180_000);
  afterAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("o enum ganha 'CONTADOR' no fim, uma vez só (três rodadas); nenhum perfil muda; igual ao do Prisma", () => {
    const perfis = () => sql(`SELECT string_agg(id || '=' || nome || '=' || tipo, ',' ORDER BY id) FROM perfis_acesso`);
    const antes = perfis();
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect(valoresDoEnum()).toBe("ADMINISTRADOR,SUPERVISOR,FINANCEIRO,TECNICO,AUXILIAR,PERSONALIZADO,ADMINISTRATIVO,CONTADOR");
    expect(perfis()).toBe(antes);
    expect(valoresDoEnum()).toBe(valoresDoEnum(SCHEMA_PRISMA));
  });

  it("depois dele, um perfil do tipo Contador é gravado", () => {
    sql(`INSERT INTO perfis_acesso VALUES ('p4', 'Contador', 'CONTADOR')`);
    expect(sql(`SELECT tipo FROM perfis_acesso WHERE id = 'p4'`)).toBe("CONTADOR");
  });
});
