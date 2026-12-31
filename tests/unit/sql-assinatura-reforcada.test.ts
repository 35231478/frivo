/**
 * O SQL da assinatura reforçada (prisma/sql/2027-07-22_assinatura_reforcada.sql) num PostgreSQL descartável, por cima do
 * banco de hoje com dados: nada do que existe muda, a chave nasce desligada, rodar de novo não faz nada e o resultado é o do
 * schema do Prisma. Pula sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL, RAIZ = path.resolve(__dirname, "../.."), ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-22_assinatura_reforcada.sql");
const SCHEMA = `teste_sql_reforcada_${process.pid}`;
const NOVAS = ["assinatura_provas", "assinatura_vistos"], MUDADAS = ["admissao_config", "documento_emitidos"];

const psql = (args: string[], schema = SCHEMA) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();
const sql = (q: string) => psql(["-c", q]);
const retrato = (t: string) => [
  sql(`SELECT column_name || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = '${t}' ORDER BY column_name`),
  sql(`SELECT indexdef FROM pg_indexes WHERE schemaname = '${SCHEMA}' AND tablename = '${t}' ORDER BY indexname`),
  sql(`SELECT conname || ' ' || pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = '"${t}"'::regclass ORDER BY conname`),
].join("\n--\n");

describe.skipIf(!URL)("SQL da assinatura reforçada (PostgreSQL real)", () => {
  let doPrisma: Record<string, string>;
  beforeAll(() => {
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${SCHEMA}` }, stdio: "pipe",
    });
    // A coluna que veio no SQL seguinte (2027-07-23) não é deste arquivo
    sql(`ALTER TABLE "assinatura_provas" DROP COLUMN "sequencia_em"`);
    doPrisma = Object.fromEntries([...NOVAS, ...MUDADAS].map((t) => [t, retrato(t)]));
    // De volta ao banco de antes: sem as tabelas e as colunas novas, com o que as empresas já têm
    sql(`DROP TABLE "assinatura_vistos", "assinatura_provas";
      ALTER TABLE "admissao_config" DROP COLUMN "assinatura_reforcada", DROP COLUMN "representante_nome", DROP COLUMN "representante_cargo";
      ALTER TABLE "documento_emitidos" DROP COLUMN "link_token", DROP COLUMN "link_expira_em", DROP COLUMN "link_criado_em", DROP COLUMN "link_criado_por_id";
      INSERT INTO "empresas" ("id", "nome", "cnpj", "email", "atualizado_em") VALUES ('e1', 'Clima Modelo', '1', 'a@x.com', now());
      INSERT INTO "tecnicos" ("id", "empresa_id", "nome", "cpf", "telefone", "atualizado_em") VALUES ('t1', 'e1', 'Marina Exemplo', '1', '1', now());
      INSERT INTO "admissao_config" ("id", "empresa_id", "contrato_modelo", "atualizado_em") VALUES ('c1', 'e1', 'CLÁUSULA 1', now());
      INSERT INTO "documento_emitidos" ("id", "empresa_id", "colaborador_id", "tipo", "titulo", "texto", "atualizado_em") VALUES ('d1', 'e1', 't1', 'TERMO', 'Termo', 'Recebi.', now());`);
  }, 180_000);
  afterAll(() => { psql(["-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`], "public"); });

  it("a chave nasce desligada, o que existe não muda e o resultado é o do Prisma", () => {
    const antes = sql(`SELECT "id", "contrato_modelo", "validade_dias" FROM "admissao_config"`) + sql(`SELECT "id", "texto", "criado_em" FROM "documento_emitidos"`);
    psql(["-f", ARQUIVO]);
    expect(sql(`SELECT "id", "contrato_modelo", "validade_dias" FROM "admissao_config"`) + sql(`SELECT "id", "texto", "criado_em" FROM "documento_emitidos"`)).toBe(antes);
    expect(sql(`SELECT "assinatura_reforcada", "representante_nome" IS NULL FROM "admissao_config"`)).toBe("f|t");
    expect(sql(`SELECT "link_token" IS NULL FROM "documento_emitidos"`)).toBe("t");
    for (const t of [...NOVAS, ...MUDADAS]) expect(retrato(t), t).toBe(doPrisma[t]);
  });

  it("rodar de novo, com prova gravada, não muda nada; excluir o documento leva a prova e os vistos", () => {
    sql(`INSERT INTO "assinatura_provas" ("id", "empresa_id", "documento_emitido_id") VALUES ('p1', 'e1', 'd1'); INSERT INTO "assinatura_vistos" ("id", "prova_id", "ordem", "titulo", "hash") VALUES ('v1', 'p1', 1, 'Início', 'x')`);
    const antes = NOVAS.map(retrato).join() + sql(`SELECT * FROM "assinatura_provas"`);
    psql(["-f", ARQUIVO]); psql(["-f", ARQUIVO]);
    expect(NOVAS.map(retrato).join() + sql(`SELECT * FROM "assinatura_provas"`)).toBe(antes);
    sql(`DELETE FROM "documento_emitidos"`);
    expect(sql(`SELECT count(*) FROM "assinatura_vistos"`)).toBe("0");
  });
});
