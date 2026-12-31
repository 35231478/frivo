/**
 * O SQL da OS registrada depois do serviço (prisma/sql/2027-07-25_os_registro_depois.sql) num PostgreSQL descartável, por
 * cima do banco de hoje com dados: a OS que existe não muda, rodar de novo não faz nada e o resultado é o do schema do
 * Prisma. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL, RAIZ = path.resolve(__dirname, "../.."), ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-25_os_registro_depois.sql");
const SCHEMA = `teste_sql_registro_${process.pid}`;
const TABELAS = ["os_registros_depois"];

const psql = (args: string[], schema = SCHEMA) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();
const sql = (q: string) => psql(["-c", q]);
const retrato = (t: string) => [
  sql(`SELECT column_name || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = '${t}' ORDER BY column_name`),
  sql(`SELECT indexdef FROM pg_indexes WHERE schemaname = '${SCHEMA}' AND tablename = '${t}' ORDER BY indexname`),
  sql(`SELECT conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = '"${t}"'::regclass ORDER BY conname`),
].join("\n--\n");

describe.skipIf(!URL)("SQL da OS registrada depois (PostgreSQL real)", () => {
  let doPrisma: Record<string, string>;
  beforeAll(() => {
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${SCHEMA}` }, stdio: "pipe",
    });
    doPrisma = Object.fromEntries(TABELAS.map((t) => [t, retrato(t)]));
    // De volta ao banco de antes, com uma OS aberta
    sql(`DROP TABLE "os_registros_depois";
      INSERT INTO "empresas" ("id", "nome", "cnpj", "email", "atualizado_em") VALUES ('e1', 'Clima Modelo', '1', 'a@x.com', now());
      INSERT INTO "usuarios" ("id", "empresa_id", "nome", "email", "senha", "atualizado_em") VALUES ('u1', 'e1', 'Marina Exemplo', 'm@x.com', 'x', now());
      INSERT INTO "clientes" ("id", "empresa_id", "nome", "atualizado_em") VALUES ('c1', 'e1', 'Padaria Exemplo', now());
      INSERT INTO "ordens_servico" ("id", "empresa_id", "numero", "cliente_id", "criado_por_id", "descricao", "atualizado_em") VALUES ('o1', 'e1', 'OS-1', 'c1', 'u1', 'Limpeza', now());`);
  }, 180_000);
  afterAll(() => { psql(["-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`], "public"); });

  it("a OS que existe não muda e o resultado é o do Prisma", () => {
    const linha = () => sql(`SELECT * FROM "ordens_servico"`), antes = linha();
    psql(["-f", ARQUIVO]);
    expect(linha()).toBe(antes);
    for (const t of TABELAS) expect(retrato(t), t).toBe(doPrisma[t]);
  });

  it("rodar de novo, com registro gravado, não muda nada; a chave não se repete na empresa; excluir a OS leva a marca", () => {
    sql(`INSERT INTO "os_registros_depois" ("id", "empresa_id", "ordem_servico_id", "chave", "usuario_id", "registrado_em") VALUES ('r1', 'e1', 'o1', 'k1', 'u1', now())`);
    const tudo = () => TABELAS.map((t) => retrato(t) + sql(`SELECT * FROM "${t}"`)).join(), antes = tudo();
    psql(["-f", ARQUIVO]); psql(["-f", ARQUIVO]);
    expect(tudo()).toBe(antes);
    expect(() => sql(`INSERT INTO "os_registros_depois" ("id", "empresa_id", "ordem_servico_id", "chave", "registrado_em") VALUES ('r2', 'e1', 'o1', 'k1', now())`)).toThrow();
    sql(`DELETE FROM "ordens_servico" WHERE "id" = 'o1'`);
    expect(sql(`SELECT count(*) FROM "os_registros_depois"`)).toBe("0");
  });
});
