/**
 * ATENDIMENTO WHATSAPP (Fase 1, PR 4) — o SQL de produção da conversa → OS (prisma/sql/2027-04-07_whatsapp_os.sql)
 * rodado de verdade num PostgreSQL, TRÊS vezes, por cima das tabelas de hoje (inclusive as dos PRs 1 e 2, já aplicadas):
 *  - acrescenta o valor 'WHATSAPP' ao enum "OrigemOS" (no fim; nenhuma OS existente muda de origem);
 *  - cria só a tabela nova "whatsapp_vinculos", com os únicos (conversa, OS) e (conversa, orçamento) e as chaves;
 *  - é idempotente (2ª e 3ª rodadas não falham nem duplicam nada);
 *  - NÃO mexe em nenhuma tabela que já existe: mesmas colunas e mesmas linhas antes e depois;
 *  - o schema do Prisma bate com o SQL (mesmas colunas, índices e chaves, e o mesmo enum).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-whatsapp-os
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const PR1 = path.join(RAIZ, "prisma/sql/2027-04-05_whatsapp_atendimento.sql");
const PR2 = path.join(RAIZ, "prisma/sql/2027-04-06_whatsapp_leituras.sql");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-07_whatsapp_os.sql");
const SCHEMA = `teste_sql_wa_os_${process.pid}`;
const SCHEMA_PRISMA = `teste_sql_wa_os_prisma_${process.pid}`;
const EXISTENTES = ["empresas", "usuarios", "clientes", "contatos_cliente", "ordens_servico", "orcamentos", "whatsapp_contas", "whatsapp_conversas", "whatsapp_mensagens", "whatsapp_leituras"];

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
const valoresDoEnum = (schema = SCHEMA) => sql(`SELECT string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder) FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE t.typname = 'OrigemOS' AND n.nspname = '${schema}'`, schema);

describe.skipIf(!URL)("SQL de produção: Atendimento WhatsApp, conversa → OS (PostgreSQL real)", () => {
  const antes: Record<string, { colunas: string; conteudo: string }> = {};

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `CREATE SCHEMA ${SCHEMA};`]);
    // As tabelas de hoje (o que o SQL toca), com OS de todas as origens que já existem
    sql(`
      CREATE TYPE "OrigemOS" AS ENUM ('MANUAL', 'RECORRENTE', 'PORTAL_CLIENTE');
      CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
      CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "nome" TEXT NOT NULL);
      CREATE TABLE "clientes" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "nome" TEXT NOT NULL);
      CREATE TABLE "contatos_cliente" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "cliente_id" TEXT NOT NULL, "nome" TEXT NOT NULL);
      CREATE TABLE "ordens_servico" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "numero" TEXT NOT NULL, "origem" "OrigemOS" NOT NULL DEFAULT 'MANUAL');
      CREATE TABLE "orcamentos" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "codigo" TEXT NOT NULL);
      INSERT INTO empresas VALUES ('e1', 'Empresa Fictícia'), ('e2', 'Outra Fictícia');
      INSERT INTO usuarios VALUES ('u1', 'e1', 'Ana');
      INSERT INTO ordens_servico VALUES ('o1', 'e1', 'OS-1', 'MANUAL'), ('o2', 'e1', 'OS-2', 'RECORRENTE'), ('o3', 'e1', 'OS-3', 'PORTAL_CLIENTE');
      INSERT INTO orcamentos VALUES ('q1', 'e1', 'ORC-1');
    `);
    // Os PRs 1 e 2, como estão em produção (já aplicados), com uma conversa e uma mensagem
    rodar(PR1);
    rodar(PR2);
    sql(`
      INSERT INTO whatsapp_contas (id, empresa_id, phone_number_id, waba_id, token_cifrado, chave_webhook, atualizado_em) VALUES ('a1', 'e1', '111', '222', 'x', 'k1', now());
      INSERT INTO whatsapp_conversas (id, empresa_id, conta_id, telefone, atualizado_em) VALUES ('v1', 'e1', 'a1', '5562999990000', now());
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

  it("as tabelas que já existiam ficam IGUAIS: mesmas colunas, mesmas linhas (nenhuma OS muda de origem)", () => {
    for (const t of EXISTENTES) expect({ t, ...antes[t] }).toEqual({ t, colunas: colunas(t), conteudo: conteudo(t) });
    expect(sql(`SELECT string_agg(id || '=' || origem, ',' ORDER BY id) FROM ordens_servico`)).toBe("o1=MANUAL,o2=RECORRENTE,o3=PORTAL_CLIENTE");
  });

  it("o enum ganha 'WHATSAPP' no fim, uma vez só (três rodadas)", () => {
    expect(valoresDoEnum()).toBe("MANUAL,RECORRENTE,PORTAL_CLIENTE,WHATSAPP");
    sql(`INSERT INTO ordens_servico VALUES ('o4', 'e1', 'OS-4', 'WHATSAPP')`);
    expect(sql(`SELECT origem FROM ordens_servico WHERE id = 'o4'`)).toBe("WHATSAPP");
  });

  it("cria a tabela nova, vazia; uma linha por (conversa, OS) e por (conversa, orçamento)", () => {
    expect(sql(`SELECT count(*) FROM whatsapp_vinculos`)).toBe("0");
    const ligar = (id: string, os: string | null, orc: string | null) =>
      `INSERT INTO whatsapp_vinculos (id, empresa_id, conversa_id, ordem_servico_id, orcamento_id, como, criado_por_id) VALUES ('${id}', 'e1', 'v1', ${os ? `'${os}'` : "NULL"}, ${orc ? `'${orc}'` : "NULL"}, 'VINCULOU', 'u1')`;
    sql(ligar("w1", "o1", null));
    sql(ligar("w2", "o4", null));
    sql(ligar("w3", null, "q1"));
    expect(falha(ligar("w4", "o1", null))).toMatch(/conversa_id_ordem_servico_id_key/);
    expect(falha(ligar("w5", null, "q1"))).toMatch(/conversa_id_orcamento_id_key/);
    expect(sql(`SELECT criado_em IS NOT NULL FROM whatsapp_vinculos WHERE id = 'w1'`)).toBe("t");
  });

  it("as chaves: OS e orçamento que não existem são recusados; apagar a conversa apaga as ligações; apagar a pessoa só a tira", () => {
    expect(falha(`INSERT INTO whatsapp_vinculos (id, empresa_id, conversa_id, ordem_servico_id, como) VALUES ('w9', 'e1', 'v1', 'nao-existe', 'VINCULOU')`)).toMatch(/ordem_servico_id_fkey/);
    expect(falha(`INSERT INTO whatsapp_vinculos (id, empresa_id, conversa_id, orcamento_id, como) VALUES ('w9', 'e1', 'v1', 'nao-existe', 'CRIOU')`)).toMatch(/orcamento_id_fkey/);
    expect(falha(`INSERT INTO whatsapp_vinculos (id, empresa_id, conversa_id, como) VALUES ('w9', 'e1', 'nao-existe', 'VINCULOU')`)).toMatch(/conversa_id_fkey/);
    expect(fks("whatsapp_vinculos")).toContain("whatsapp_vinculos_criado_por_id_fkey=FOREIGN KEY (criado_por_id) REFERENCES usuarios(id) ON UPDATE CASCADE ON DELETE SET NULL");
    expect(fks("whatsapp_vinculos")).toContain("whatsapp_vinculos_conversa_id_fkey=FOREIGN KEY (conversa_id) REFERENCES whatsapp_conversas(id) ON UPDATE CASCADE ON DELETE CASCADE");
  });

  it("o schema do Prisma cria EXATAMENTE as mesmas colunas, índices, chaves e valores do enum (o SQL não diverge do código)", () => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_PRISMA} CASCADE;`, "-c", `CREATE SCHEMA ${SCHEMA_PRISMA};`]);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${SCHEMA_PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    const t = "whatsapp_vinculos";
    expect(colunas(t)).toBe(colunas(t, SCHEMA_PRISMA));
    expect(indices(t)).toBe(indices(t, SCHEMA_PRISMA));
    expect(fks(t)).toBe(fks(t, SCHEMA_PRISMA));
    expect(valoresDoEnum()).toBe(valoresDoEnum(SCHEMA_PRISMA));
  }, 120_000);
});
