/**
 * O SQL dos documentos em lote (prisma/sql/2027-07-24_documentos_em_lote.sql) num PostgreSQL descartável, por cima do banco
 * de hoje com dados: nada do que existe muda, rodar de novo não faz nada e o resultado é o do schema do Prisma. Pula sem
 * PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL, RAIZ = path.resolve(__dirname, "../.."), ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-24_documentos_em_lote.sql");
const SCHEMA = `teste_sql_lote_${process.pid}`;
const TABELAS = ["documento_lotes", "documento_emitidos"];

const psql = (args: string[], schema = SCHEMA) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();
const sql = (q: string) => psql(["-c", q]);
const retrato = (t: string) => [
  sql(`SELECT column_name || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = '${t}' ORDER BY column_name`),
  sql(`SELECT indexdef FROM pg_indexes WHERE schemaname = '${SCHEMA}' AND tablename = '${t}' ORDER BY indexname`),
  sql(`SELECT conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = '"${t}"'::regclass ORDER BY conname`),
].join("\n--\n");

describe.skipIf(!URL)("SQL dos documentos em lote (PostgreSQL real)", () => {
  let doPrisma: Record<string, string>;
  beforeAll(() => {
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${SCHEMA}` }, stdio: "pipe",
    });
    doPrisma = Object.fromEntries(TABELAS.map((t) => [t, retrato(t)]));
    // De volta ao banco de antes, com um documento já assinado
    sql(`ALTER TABLE "documento_emitidos" DROP COLUMN "lote_id"; DROP TABLE "documento_lotes";
      INSERT INTO "empresas" ("id", "nome", "cnpj", "email", "atualizado_em") VALUES ('e1', 'Clima Modelo', '1', 'a@x.com', now());
      INSERT INTO "tecnicos" ("id", "empresa_id", "nome", "cpf", "telefone", "atualizado_em") VALUES ('t1', 'e1', 'Marina Exemplo', '1', '1', now());
      INSERT INTO "documento_emitidos" ("id", "empresa_id", "colaborador_id", "tipo", "titulo", "texto", "assinatura_em", "atualizado_em") VALUES ('d1', 'e1', 't1', 'TERMO', 'Termo', 'Recebi.', now(), now());`);
  }, 180_000);
  afterAll(() => { psql(["-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`], "public"); });

  it("o que existe não muda e o resultado é o do Prisma", () => {
    const linha = () => sql(`SELECT "id", "texto", "assinatura_em", "atualizado_em" FROM "documento_emitidos"`), antes = linha();
    psql(["-f", ARQUIVO]);
    expect(linha()).toBe(antes);
    expect(sql(`SELECT "lote_id" IS NULL FROM "documento_emitidos"`)).toBe("t");
    for (const t of TABELAS) expect(retrato(t), t).toBe(doPrisma[t]);
  });

  it("rodar de novo, com envio gravado, não muda nada; excluir o envio deixa o documento", () => {
    sql(`INSERT INTO "documento_lotes" ("id", "empresa_id", "titulo", "chave") VALUES ('l1', 'e1', 'Aditivo', 'clique-1'); UPDATE "documento_emitidos" SET "lote_id" = 'l1'`);
    const tudo = () => TABELAS.map((t) => retrato(t) + sql(`SELECT * FROM "${t}"`)).join(), antes = tudo();
    psql(["-f", ARQUIVO]); psql(["-f", ARQUIVO]);
    expect(tudo()).toBe(antes);
    sql(`DELETE FROM "documento_lotes"`);
    expect(sql(`SELECT "id", "lote_id" IS NULL FROM "documento_emitidos"`)).toBe("d1|t");
  });
});
