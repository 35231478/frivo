/**
 * ATENDIMENTO WHATSAPP (Fase 1, PR 1) — o SQL de produção rodado de verdade num PostgreSQL, numa transação só, TRÊS
 * vezes, num schema descartável com as tabelas de hoje que ele referencia (só as colunas usadas e algumas linhas):
 *  - cria as 3 tabelas novas, os índices (inclusive os ÚNICOS da idempotência e do número) e as chaves estrangeiras;
 *  - é idempotente (2ª e 3ª rodadas não falham nem duplicam nada);
 *  - NÃO mexe em nenhuma tabela que já existe: mesmas colunas e mesmas linhas antes e depois;
 *  - o schema do Prisma bate com o SQL (mesmas colunas, tipos e nulos que o `prisma db push` cria).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-whatsapp-atendimento
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-05_whatsapp_atendimento.sql");
const SCHEMA = `teste_sql_whatsapp_${process.pid}`;
const SCHEMA_PRISMA = `teste_sql_whatsapp_prisma_${process.pid}`;
const NOVAS = ["whatsapp_contas", "whatsapp_conversas", "whatsapp_mensagens"];
const EXISTENTES = ["empresas", "usuarios", "clientes", "contatos_cliente", "empresa_modulos"];

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` },
    encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const rodar = () => psql(["--single-transaction", "-f", ARQUIVO]);
const falha = (q: string) => { try { sql(q); return "gravou"; } catch (e) { return String((e as { stderr?: string }).stderr ?? e); } };
const colunas = (t: string, schema = SCHEMA) => sql(`SELECT string_agg(column_name || ':' || data_type || ':' || is_nullable || ':' || COALESCE(column_default, ''), ',' ORDER BY column_name) FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}'`, schema);
const indices = (t: string, schema = SCHEMA) => sql(`SELECT string_agg(regexp_replace(indexdef, ' ON ${schema}\\.', ' ON '), E'\\n' ORDER BY indexname) FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}'`, schema);
const fks = (t: string, schema = SCHEMA) => sql(`SELECT string_agg(conname || '=' || pg_get_constraintdef(oid), E'\\n' ORDER BY conname) FROM pg_constraint WHERE contype = 'f' AND conrelid = to_regclass('${schema}."${t}"')`, schema);
const conteudo = (t: string) => sql(`SELECT md5(COALESCE(string_agg(t::text, '|' ORDER BY t::text), '')) FROM "${t}" t`);

describe.skipIf(!URL)("SQL de produção: Atendimento WhatsApp, fundação (PostgreSQL real)", () => {
  const antes: Record<string, { colunas: string; conteudo: string }> = {};

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`]);
    sql(`
      CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
      CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "nome" TEXT NOT NULL);
      CREATE TABLE "clientes" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "nome" TEXT NOT NULL, "telefone" TEXT, "whatsapp" TEXT);
      CREATE TABLE "contatos_cliente" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "cliente_id" TEXT NOT NULL, "nome" TEXT NOT NULL, "telefone" TEXT);
      CREATE TABLE "empresa_modulos" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "modulo" TEXT NOT NULL, "ativo" BOOLEAN NOT NULL DEFAULT true);
      INSERT INTO empresas VALUES ('e1', 'Empresa Fictícia'), ('e2', 'Outra Fictícia');
      INSERT INTO usuarios VALUES ('u1', 'e1', 'Ana'), ('u2', 'e2', 'Beto');
      INSERT INTO clientes VALUES ('c1', 'e1', 'Cliente Exemplo', '(62) 3333-0000', '(62) 99999-0000');
      INSERT INTO contatos_cliente VALUES ('k1', 'e1', 'c1', 'Maria', '62999990000');
      INSERT INTO empresa_modulos VALUES ('m1', 'e1', 'veiculos', false);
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

  it("as tabelas que já existiam ficam IGUAIS: mesmas colunas, mesmas linhas (nenhum UPDATE, nenhuma linha de módulo)", () => {
    for (const t of EXISTENTES) expect({ t, ...antes[t] }).toEqual({ t, colunas: colunas(t), conteudo: conteudo(t) });
    expect(sql(`SELECT count(*) FROM empresa_modulos WHERE modulo = 'whatsapp'`)).toBe("0");
  });

  it("cria as três tabelas novas, vazias", () => {
    for (const t of NOVAS) expect(sql(`SELECT count(*) FROM "${t}"`), t).toBe("0");
  });

  it("os únicos: número no Frivo inteiro, a chave da URL, um telefone por conta e (conta, wamid) — a idempotência", () => {
    sql(`INSERT INTO whatsapp_contas (id, empresa_id, phone_number_id, waba_id, token_cifrado, chave_webhook, atualizado_em) VALUES ('a1', 'e1', '111', '222', 'x', 'k1', now())`);
    expect(falha(`INSERT INTO whatsapp_contas (id, empresa_id, phone_number_id, waba_id, token_cifrado, chave_webhook, atualizado_em) VALUES ('a2', 'e2', '111', '333', 'x', 'k2', now())`)).toMatch(/phone_number_id_key/);
    expect(falha(`INSERT INTO whatsapp_contas (id, empresa_id, phone_number_id, waba_id, token_cifrado, chave_webhook, atualizado_em) VALUES ('a2', 'e2', '999', '333', 'x', 'k1', now())`)).toMatch(/chave_webhook_key/);
    expect(sql(`SELECT origem || ',' || ativo || ',' || config::text FROM whatsapp_contas WHERE id = 'a1'`)).toBe("MANUAL,true,{}");
    sql(`INSERT INTO whatsapp_conversas (id, empresa_id, conta_id, telefone, atualizado_em) VALUES ('v1', 'e1', 'a1', '5562999990000', now())`);
    expect(sql(`SELECT situacao FROM whatsapp_conversas WHERE id = 'v1'`)).toBe("ABERTA");
    expect(falha(`INSERT INTO whatsapp_conversas (id, empresa_id, conta_id, telefone, atualizado_em) VALUES ('v2', 'e1', 'a1', '5562999990000', now())`)).toMatch(/conta_id_telefone_key/);
    const msg = (id: string, wamid: string | null) => `INSERT INTO whatsapp_mensagens (id, empresa_id, conta_id, conversa_id, wamid, direcao, tipo, status, enviada_em, atualizado_em) VALUES ('${id}', 'e1', 'a1', 'v1', ${wamid ? `'${wamid}'` : "NULL"}, 'ENTRADA', 'texto', 'RECEBIDA', now(), now())`;
    sql(msg("g1", "wamid.A"));
    expect(falha(msg("g2", "wamid.A"))).toMatch(/conta_id_wamid_key/);
    // a saída que falhou antes de chegar à Meta (sem wamid) pode repetir
    sql(msg("g3", null)); sql(msg("g4", null));
  });

  it("as chaves estrangeiras: empresa (cascade), conta (cascade), usuário/cliente/contato (set null)", () => {
    expect(falha(`INSERT INTO whatsapp_contas (id, empresa_id, phone_number_id, waba_id, token_cifrado, chave_webhook, atualizado_em) VALUES ('a9', 'nao-existe', '9', '9', 'x', 'k9', now())`)).toMatch(/empresa_id_fkey/);
    sql(`UPDATE whatsapp_conversas SET cliente_id = 'c1', contato_cliente_id = 'k1', atendente_id = 'u1' WHERE id = 'v1'`);
    expect(falha(`UPDATE whatsapp_conversas SET cliente_id = 'nao-existe' WHERE id = 'v1'`)).toMatch(/cliente_id_fkey/);
    expect(fks("whatsapp_conversas")).toContain("whatsapp_conversas_atendente_id_fkey=FOREIGN KEY (atendente_id) REFERENCES usuarios(id) ON UPDATE CASCADE ON DELETE SET NULL");
    expect(fks("whatsapp_mensagens")).toContain("whatsapp_mensagens_conversa_id_fkey=FOREIGN KEY (conversa_id) REFERENCES whatsapp_conversas(id) ON UPDATE CASCADE ON DELETE CASCADE");
  });

  it("o schema do Prisma cria EXATAMENTE as mesmas colunas, índices e chaves (o SQL não diverge do código)", () => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_PRISMA} CASCADE; CREATE SCHEMA ${SCHEMA_PRISMA};`]);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${SCHEMA_PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    for (const t of NOVAS) {
      expect(colunas(t), t).toBe(colunas(t, SCHEMA_PRISMA));
      expect(indices(t), t).toBe(indices(t, SCHEMA_PRISMA));
      expect(fks(t), t).toBe(fks(t, SCHEMA_PRISMA));
    }
  }, 120_000);
});
