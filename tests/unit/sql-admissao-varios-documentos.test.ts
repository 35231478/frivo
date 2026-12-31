/**
 * O SQL dos documentos junto com o contrato (prisma/sql/2027-07-23_admissao_varios_documentos.sql) num PostgreSQL
 * descartável, por cima do banco de hoje com dados: nada do que existe muda, a lista nasce vazia, rodar de novo não faz nada
 * e o resultado é o do schema do Prisma. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL, RAIZ = path.resolve(__dirname, "../.."), ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-23_admissao_varios_documentos.sql");
const SCHEMA = `teste_sql_fila_${process.pid}`;
const MUDADAS = ["admissao_config", "documento_emitidos", "assinatura_provas"];

const psql = (args: string[], schema = SCHEMA) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();
const sql = (q: string) => psql(["-c", q]);
const retrato = (t: string) => [
  sql(`SELECT column_name || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = '${t}' ORDER BY column_name`),
  sql(`SELECT indexdef FROM pg_indexes WHERE schemaname = '${SCHEMA}' AND tablename = '${t}' ORDER BY indexname`),
  sql(`SELECT conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = '"${t}"'::regclass ORDER BY conname`),
].join("\n--\n");

describe.skipIf(!URL)("SQL dos documentos junto com o contrato (PostgreSQL real)", () => {
  let doPrisma: Record<string, string>;
  beforeAll(() => {
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${SCHEMA}` }, stdio: "pipe",
    });
    doPrisma = Object.fromEntries(MUDADAS.map((t) => [t, retrato(t)]));
    // De volta ao banco de antes, com o que as empresas já têm: documento assinado, prova e configuração
    sql(`ALTER TABLE "admissao_config" DROP COLUMN "documentos_assinar";
      ALTER TABLE "documento_emitidos" DROP COLUMN "admissao_id", DROP COLUMN "obrigatorio", DROP COLUMN "ordem", DROP COLUMN "recusado_em", DROP COLUMN "recusa_motivo", DROP COLUMN "recusa_ip", DROP COLUMN "recusa_user_agent";
      ALTER TABLE "assinatura_provas" DROP COLUMN "sequencia_em";
      INSERT INTO "empresas" ("id", "nome", "cnpj", "email", "atualizado_em") VALUES ('e1', 'Clima Modelo', '1', 'a@x.com', now());
      INSERT INTO "tecnicos" ("id", "empresa_id", "nome", "cpf", "telefone", "atualizado_em") VALUES ('t1', 'e1', 'Marina Exemplo', '1', '1', now());
      INSERT INTO "admissao_config" ("id", "empresa_id", "contrato_modelo", "assinatura_reforcada", "atualizado_em") VALUES ('c1', 'e1', 'CLÁUSULA 1', true, now());
      INSERT INTO "admissoes" ("id", "empresa_id", "colaborador_id", "token", "expira_em", "atualizado_em") VALUES ('a1', 'e1', 't1', 'tok', now(), now());
      INSERT INTO "documento_emitidos" ("id", "empresa_id", "colaborador_id", "tipo", "titulo", "texto", "assinatura_em", "atualizado_em") VALUES ('d1', 'e1', 't1', 'TERMO', 'Termo', 'Recebi.', now(), now());
      INSERT INTO "assinatura_provas" ("id", "empresa_id", "documento_emitido_id", "hash") VALUES ('p1', 'e1', 'd1', 'x');`);
  }, 180_000);
  afterAll(() => { psql(["-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`], "public"); });

  const ANTES = () => sql(`SELECT "id", "contrato_modelo", "assinatura_reforcada", "atualizado_em" FROM "admissao_config"`)
    + sql(`SELECT "id", "texto", "assinatura_em", "atualizado_em" FROM "documento_emitidos"`) + sql(`SELECT "id", "hash" FROM "assinatura_provas"`);

  it("a lista nasce vazia, o que existe não muda e o resultado é o do Prisma", () => {
    const antes = ANTES();
    psql(["-f", ARQUIVO]);
    expect(ANTES()).toBe(antes);
    expect(sql(`SELECT "documentos_assinar" IS NULL FROM "admissao_config"`)).toBe("t");
    expect(sql(`SELECT "admissao_id" IS NULL, "obrigatorio", "ordem", "recusado_em" IS NULL FROM "documento_emitidos"`)).toBe("t|f|0|t");
    for (const t of MUDADAS) expect(retrato(t), t).toBe(doPrisma[t]);
  });

  it("rodar de novo, com a lista em uso, não muda nada; excluir a admissão deixa o documento assinado na ficha", () => {
    sql(`UPDATE "admissao_config" SET "documentos_assinar" = '[{"modeloId":"m1"}]'; UPDATE "documento_emitidos" SET "admissao_id" = 'a1', "obrigatorio" = true`);
    const tudo = () => MUDADAS.map((t) => retrato(t) + sql(`SELECT * FROM "${t}"`)).join(), antes = tudo();
    psql(["-f", ARQUIVO]); psql(["-f", ARQUIVO]);
    expect(tudo()).toBe(antes);
    sql(`DELETE FROM "admissoes"`);
    expect(sql(`SELECT "id", "admissao_id" IS NULL FROM "documento_emitidos"`)).toBe("d1|t");
  });
});
