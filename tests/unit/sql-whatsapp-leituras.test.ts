/**
 * ATENDIMENTO WHATSAPP (Fase 1, PR 2) — o SQL de produção do lido/não lido (prisma/sql/2027-04-06_whatsapp_leituras.sql)
 * rodado de verdade num PostgreSQL, TRÊS vezes, por cima das tabelas de hoje (inclusive as do PR 1, já aplicadas):
 *  - cria só a tabela nova "whatsapp_leituras", com o único (conversa, pessoa) e as chaves estrangeiras em cascata;
 *  - é idempotente (2ª e 3ª rodadas não falham nem duplicam nada);
 *  - NÃO mexe em nenhuma tabela que já existe: mesmas colunas e mesmas linhas antes e depois;
 *  - o schema do Prisma bate com o SQL (mesmas colunas, índices e chaves que o `prisma db push` cria).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-whatsapp-leituras
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const PR1 = path.join(RAIZ, "prisma/sql/2027-04-05_whatsapp_atendimento.sql");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-06_whatsapp_leituras.sql");
const SCHEMA = `teste_sql_wa_leituras_${process.pid}`;
const SCHEMA_PRISMA = `teste_sql_wa_leituras_prisma_${process.pid}`;
const EXISTENTES = ["empresas", "usuarios", "clientes", "contatos_cliente", "whatsapp_contas", "whatsapp_conversas", "whatsapp_mensagens"];

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` },
    encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const rodar = (arquivo = ARQUIVO) => psql(["--single-transaction", "-f", arquivo]);
const falha = (q: string) => { try { sql(q); return "gravou"; } catch (e) { return String((e as { stderr?: string }).stderr ?? e); } };
const colunas = (t: string, schema = SCHEMA) => sql(`SELECT string_agg(column_name || ':' || data_type || ':' || is_nullable || ':' || COALESCE(column_default, ''), ',' ORDER BY column_name) FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}'`, schema);
const indices = (t: string, schema = SCHEMA) => sql(`SELECT string_agg(regexp_replace(indexdef, ' ON ${schema}\\.', ' ON '), E'\\n' ORDER BY indexname) FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}'`, schema);
const fks = (t: string, schema = SCHEMA) => sql(`SELECT string_agg(conname || '=' || pg_get_constraintdef(oid), E'\\n' ORDER BY conname) FROM pg_constraint WHERE contype = 'f' AND conrelid = to_regclass('${schema}."${t}"')`, schema);
const conteudo = (t: string) => sql(`SELECT md5(COALESCE(string_agg(t::text, '|' ORDER BY t::text), '')) FROM "${t}" t`);

describe.skipIf(!URL)("SQL de produção: Atendimento WhatsApp, lido/não lido (PostgreSQL real)", () => {
  const antes: Record<string, { colunas: string; conteudo: string }> = {};

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `CREATE SCHEMA ${SCHEMA};`]);
    sql(`
      CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
      CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "nome" TEXT NOT NULL);
      CREATE TABLE "clientes" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "nome" TEXT NOT NULL);
      CREATE TABLE "contatos_cliente" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "cliente_id" TEXT NOT NULL, "nome" TEXT NOT NULL);
      INSERT INTO empresas VALUES ('e1', 'Empresa Fictícia'), ('e2', 'Outra Fictícia');
      INSERT INTO usuarios VALUES ('u1', 'e1', 'Ana'), ('u2', 'e1', 'Bia');
    `);
    // O PR 1, como está em produção (já aplicado), com uma conversa e uma mensagem
    rodar(PR1);
    sql(`
      INSERT INTO whatsapp_contas (id, empresa_id, phone_number_id, waba_id, token_cifrado, chave_webhook, atualizado_em) VALUES ('a1', 'e1', '111', '222', 'x', 'k1', now());
      INSERT INTO whatsapp_conversas (id, empresa_id, conta_id, telefone, atendente_id, atualizado_em) VALUES ('v1', 'e1', 'a1', '5562999990000', 'u1', now());
      INSERT INTO whatsapp_mensagens (id, empresa_id, conta_id, conversa_id, wamid, direcao, tipo, status, enviada_em, atualizado_em) VALUES ('g1', 'e1', 'a1', 'v1', 'wamid.A', 'ENTRADA', 'texto', 'RECEBIDA', now(), now());
    `);
    for (const t of EXISTENTES) antes[t] = { colunas: colunas(t), conteudo: conteudo(t) };
    rodar();
    rodar();
    rodar();
  });
  afterAll(() => {
    if (process.env.MANTER) return;
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("as tabelas que já existiam ficam IGUAIS: mesmas colunas, mesmas linhas", () => {
    for (const t of EXISTENTES) expect({ t, ...antes[t] }).toEqual({ t, colunas: colunas(t), conteudo: conteudo(t) });
  });

  it("cria a tabela nova, vazia; uma leitura por (conversa, pessoa)", () => {
    expect(sql(`SELECT count(*) FROM whatsapp_leituras`)).toBe("0");
    const ler = (id: string, u: string) => `INSERT INTO whatsapp_leituras (id, empresa_id, conversa_id, usuario_id, lida_ate, atualizado_em) VALUES ('${id}', 'e1', 'v1', '${u}', now(), now())`;
    sql(ler("l1", "u1"));
    sql(ler("l2", "u2"));
    expect(falha(ler("l3", "u1"))).toMatch(/conversa_id_usuario_id_key/);
  });

  it("as chaves estrangeiras: empresa, conversa e pessoa (cascade — apagar a conversa apaga as leituras)", () => {
    expect(falha(`INSERT INTO whatsapp_leituras (id, empresa_id, conversa_id, usuario_id, lida_ate, atualizado_em) VALUES ('l9', 'e1', 'nao-existe', 'u1', now(), now())`)).toMatch(/conversa_id_fkey/);
    expect(falha(`INSERT INTO whatsapp_leituras (id, empresa_id, conversa_id, usuario_id, lida_ate, atualizado_em) VALUES ('l9', 'e1', 'v1', 'nao-existe', now(), now())`)).toMatch(/usuario_id_fkey/);
    expect(fks("whatsapp_leituras")).toContain("whatsapp_leituras_conversa_id_fkey=FOREIGN KEY (conversa_id) REFERENCES whatsapp_conversas(id) ON UPDATE CASCADE ON DELETE CASCADE");
  });

  it("o schema do Prisma cria EXATAMENTE as mesmas colunas, índices e chaves (o SQL não diverge do código)", () => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_PRISMA} CASCADE;`, "-c", `CREATE SCHEMA ${SCHEMA_PRISMA};`]);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${SCHEMA_PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    const t = "whatsapp_leituras";
    expect(colunas(t)).toBe(colunas(t, SCHEMA_PRISMA));
    expect(indices(t)).toBe(indices(t, SCHEMA_PRISMA));
    expect(fks(t)).toBe(fks(t, SCHEMA_PRISMA));
  }, 120_000);
});
