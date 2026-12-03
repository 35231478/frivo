/**
 * CALENDÁRIO (anotações de 01/12) — o SQL de produção (prisma/sql/2027-03-31_calendario_gaveta.sql) rodado de verdade num
 * PostgreSQL descartável, POR CIMA de uma tabela de atividades com linhas: uma coluna nova ("sem_horario", false em toda
 * linha que já existe); idempotente (três vezes); só ADD COLUMN com guarda; igual ao que o Prisma espera (`prisma db push`).
 * E o SQL OPCIONAL de dado (docs/sql-opcional/atividades-pmoc-sem-horario.sql): marca só a visita aberta do PMOC ao
 * meio-dia, a prévia vem antes, e rodar de novo não acha mais nada.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-calendario-gaveta
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-31_calendario_gaveta.sql");
const OPCIONAL = path.join(RAIZ, "docs/sql-opcional/atividades-pmoc-sem-horario.sql");
const SCHEMA = `teste_sql_cal_gaveta_${process.pid}`;
const PRISMA = `teste_sql_cal_gaveta_prisma_${process.pid}`;
const T = "atividades_os";

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const coluna = (schema: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${T}' AND column_name = 'sem_horario'`, schema);
const estrutura = (schema: string) => sql(`SELECT string_agg(column_name || ':' || data_type, ',' ORDER BY column_name)
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${T}' AND column_name <> 'sem_horario'`, schema);

describe.skipIf(!URL)("SQL de produção: a visita 'sem horário' (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    // A BASE mínima: as tabelas que o SQL de produção e o opcional tocam, com linhas (dados fictícios)
    sql(`
      CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
      CREATE TABLE "ordens_servico" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "numero" TEXT NOT NULL, "status" TEXT NOT NULL);
      CREATE TABLE "pmoc_execucoes" ("id" TEXT PRIMARY KEY, "ordem_servico_id" TEXT);
      CREATE TABLE "${T}" ("id" TEXT PRIMARY KEY, "ordem_servico_id" TEXT NOT NULL, "titulo" TEXT NOT NULL, "status" TEXT NOT NULL DEFAULT 'AGENDADA',
        "data_agendada" TIMESTAMP(3), "atualizado_em" TIMESTAMP(3) NOT NULL DEFAULT now());
      INSERT INTO "empresas" VALUES ('e1', 'Clima Exemplo (fictícia)');
      INSERT INTO "ordens_servico" VALUES ('o1', 'e1', 'OS-1', 'AGENDADA'), ('o2', 'e1', 'OS-2', 'AGENDADA'), ('o3', 'e1', 'OS-3', 'CONCLUIDA'), ('o4', 'e1', 'OS-4', 'AGENDADA');
      INSERT INTO "pmoc_execucoes" VALUES ('x1', 'o1'), ('x2', 'o2'), ('x3', 'o3');
      INSERT INTO "${T}" ("id", "ordem_servico_id", "titulo", "status", "data_agendada") VALUES
        ('a1', 'o1', 'PMOC ao meio-dia', 'AGENDADA', '2026-11-25 15:00:00'),
        ('a2', 'o2', 'PMOC remarcada às 09h', 'AGENDADA', '2026-11-25 12:00:00'),
        ('a3', 'o3', 'PMOC concluída', 'CONCLUIDA', '2026-11-25 15:00:00'),
        ('a4', 'o4', 'Manual ao meio-dia (não é do PMOC)', 'AGENDADA', '2026-11-25 15:00:00'),
        ('a5', 'o1', 'PMOC cancelada', 'CANCELADA', '2026-11-26 15:00:00');
    `);
    psql(["-f", ARQUIVO]);
  }, 120_000);
  afterAll(() => { if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("uma coluna nova, false em toda linha que já existia (sem UPDATE); idempotente (três vezes); o resto da tabela igual", () => {
    expect(sql(`SELECT string_agg("id" || '=' || "sem_horario", ',' ORDER BY "id") FROM "${T}"`)).toBe("a1=false,a2=false,a3=false,a4=false,a5=false");
    const antes = [coluna(SCHEMA), estrutura(SCHEMA)];
    for (let i = 0; i < 3; i++) psql(["-f", ARQUIVO]);
    expect([coluna(SCHEMA), estrutura(SCHEMA)]).toEqual(antes);
    expect(coluna(SCHEMA)).toBe("sem_horario boolean NO false");
  });

  it("aditivo: só ADD COLUMN IF NOT EXISTS, numa transação, só em atividades_os; nada de DROP/UPDATE/RENAME", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(fonte).not.toMatch(/CREATE TYPE|ALTER TYPE|DROP |TRUNCATE|DELETE |UPDATE |ALTER COLUMN|RENAME|INSERT /);
    expect(fonte.match(/ADD COLUMN IF NOT EXISTS/g)).toHaveLength(1);
    expect([...new Set([...fonte.matchAll(/ALTER TABLE "([^"]+)"/g)].map((m) => m[1]))]).toEqual([T]);
    expect(fonte).toMatch(/^BEGIN;[\s\S]*COMMIT;\s*$/m);
    const cabecalho = fs.readFileSync(ARQUIVO, "utf8");
    expect(cabecalho).toContain("ADITIVO e IDEMPOTENTE");
    expect(cabecalho).toContain('psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma/sql/2027-03-31_calendario_gaveta.sql');
  });

  it("a coluna fica EXATAMENTE como o Prisma espera", () => {
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    expect(coluna(SCHEMA)).toBe(coluna(PRISMA));
  }, 180_000);

  it("o SQL OPCIONAL: a prévia vem antes e só lê; marca SÓ a visita aberta do PMOC ao meio-dia; rodar de novo não acha nada", () => {
    const texto = fs.readFileSync(OPCIONAL, "utf8");
    expect(texto.indexOf("PRÉVIA")).toBeLessThan(texto.indexOf("BEGIN;"));
    expect(texto.slice(0, texto.indexOf("BEGIN;")).split("\n").filter((l) => !l.trim().startsWith("--")).join("\n")).not.toMatch(/UPDATE |INSERT |DELETE /);
    const saida = psql(["-f", OPCIONAL]);
    expect(saida).toContain("OS-1"); // a prévia listou a do PMOC ao meio-dia
    expect(sql(`SELECT string_agg("id", ',' ORDER BY "id") FROM "${T}" WHERE "sem_horario"`)).toBe("a1");
    // de novo: a prévia não acha mais nada, e nada muda
    const segunda = psql(["-f", OPCIONAL]);
    expect(segunda).not.toContain("OS-1");
    expect(sql(`SELECT string_agg("id", ',' ORDER BY "id") FROM "${T}" WHERE "sem_horario"`)).toBe("a1");
  });
});
