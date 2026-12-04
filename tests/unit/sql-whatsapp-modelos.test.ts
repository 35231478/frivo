/**
 * ATENDIMENTO WHATSAPP (Fase 1, PR 5) — o SQL de produção dos modelos (prisma/sql/2027-04-08_whatsapp_modelos.sql)
 * rodado de verdade num PostgreSQL, TRÊS vezes, por cima das tabelas de hoje (as dos PRs 1, 2 e 4, já aplicadas):
 *  - cria só a tabela nova "whatsapp_modelos", com o único (conta, nome, idioma) e as chaves;
 *  - é idempotente (2ª e 3ª rodadas não falham nem duplicam nada);
 *  - NÃO mexe em nenhuma tabela que já existe: mesmas colunas e mesmas linhas antes e depois (a `config` da conta, onde
 *    ficam os alarmes e a resposta automática, inclusive);
 *  - o schema do Prisma bate com o SQL (mesmas colunas, índices e chaves).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-whatsapp-modelos
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const PR1 = path.join(RAIZ, "prisma/sql/2027-04-05_whatsapp_atendimento.sql");
const PR2 = path.join(RAIZ, "prisma/sql/2027-04-06_whatsapp_leituras.sql");
const PR4 = path.join(RAIZ, "prisma/sql/2027-04-07_whatsapp_os.sql");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-08_whatsapp_modelos.sql");
const SCHEMA = `teste_sql_wa_mod_${process.pid}`;
const SCHEMA_PRISMA = `teste_sql_wa_mod_prisma_${process.pid}`;
const EXISTENTES = ["empresas", "usuarios", "clientes", "contatos_cliente", "ordens_servico", "orcamentos", "whatsapp_contas", "whatsapp_conversas", "whatsapp_mensagens", "whatsapp_leituras", "whatsapp_vinculos"];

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

describe.skipIf(!URL)("SQL de produção: Atendimento WhatsApp, modelos de mensagem (PostgreSQL real)", () => {
  const antes: Record<string, { colunas: string; conteudo: string }> = {};

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `CREATE SCHEMA ${SCHEMA};`]);
    // As tabelas de hoje que os SQLs do WhatsApp tocam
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
      INSERT INTO ordens_servico VALUES ('o1', 'e1', 'OS-1', 'MANUAL');
    `);
    // Os PRs 1, 2 e 4, como estão em produção (já aplicados), com uma conta com preferências gravadas
    rodar(PR1);
    rodar(PR2);
    rodar(PR4);
    sql(`
      INSERT INTO whatsapp_contas (id, empresa_id, phone_number_id, waba_id, token_cifrado, chave_webhook, config, atualizado_em)
        VALUES ('a1', 'e1', '111', '222', 'x', 'k1', '{"alarmes":{"semRespostaMin":15,"semOsMin":null}}', now()),
               ('a2', 'e2', '333', '444', 'y', 'k2', '{}', now());
      INSERT INTO whatsapp_conversas (id, empresa_id, conta_id, telefone, atualizado_em) VALUES ('v1', 'e1', 'a1', '5562999990000', now());
      INSERT INTO whatsapp_mensagens (id, empresa_id, conta_id, conversa_id, wamid, direcao, tipo, status, enviada_em, atualizado_em) VALUES ('g1', 'e1', 'a1', 'v1', 'wamid.A', 'ENTRADA', 'texto', 'RECEBIDA', now(), now());
      INSERT INTO whatsapp_vinculos (id, empresa_id, conversa_id, ordem_servico_id, como) VALUES ('w1', 'e1', 'v1', 'o1', 'VINCULOU');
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

  it("as tabelas que já existiam ficam IGUAIS: mesmas colunas, mesmas linhas (a config da conta inclusive)", () => {
    for (const t of EXISTENTES) expect({ t, ...antes[t] }).toEqual({ t, colunas: colunas(t), conteudo: conteudo(t) });
    expect(sql(`SELECT config::text FROM whatsapp_contas WHERE id = 'a1'`)).toBe('{"alarmes": {"semOsMin": null, "semRespostaMin": 15}}');
  });

  it("cria a tabela nova, vazia, com os padrões; um modelo por (conta, nome, idioma)", () => {
    expect(sql(`SELECT count(*) FROM whatsapp_modelos`)).toBe("0");
    const criar = (id: string, conta: string, nome: string, idioma = "pt_BR") =>
      `INSERT INTO whatsapp_modelos (id, empresa_id, conta_id, nome, idioma, corpo, criado_por_id, atualizado_em) VALUES ('${id}', '${conta === "a1" ? "e1" : "e2"}', '${conta}', '${nome}', '${idioma}', 'Olá {{1}}', ${conta === "a1" ? "'u1'" : "NULL"}, now())`;
    sql(criar("m1", "a1", "retorno_atendimento"));
    sql(criar("m2", "a1", "retorno_atendimento", "en_US")); // o mesmo modelo em outro idioma
    sql(criar("m3", "a2", "retorno_atendimento")); // o mesmo nome em outra empresa
    expect(falha(criar("m4", "a1", "retorno_atendimento"))).toMatch(/conta_id_nome_idioma_key/);
    expect(sql(`SELECT idioma || ',' || categoria || ',' || ativo || ',' || (criado_em IS NOT NULL) FROM whatsapp_modelos WHERE id = 'm1'`)).toBe("pt_BR,UTILITY,true,true");
  });

  it("as chaves: conta que não existe é recusada; apagar a conta apaga os modelos dela; apagar a pessoa só a tira", () => {
    expect(falha(`INSERT INTO whatsapp_modelos (id, empresa_id, conta_id, nome, corpo, atualizado_em) VALUES ('m9', 'e1', 'nao-existe', 'x', 'y', now())`)).toMatch(/conta_id_fkey/);
    expect(fks("whatsapp_modelos")).toContain("whatsapp_modelos_conta_id_fkey=FOREIGN KEY (conta_id) REFERENCES whatsapp_contas(id) ON UPDATE CASCADE ON DELETE CASCADE");
    expect(fks("whatsapp_modelos")).toContain("whatsapp_modelos_criado_por_id_fkey=FOREIGN KEY (criado_por_id) REFERENCES usuarios(id) ON UPDATE CASCADE ON DELETE SET NULL");
    expect(fks("whatsapp_modelos")).toContain("whatsapp_modelos_empresa_id_fkey=FOREIGN KEY (empresa_id) REFERENCES empresas(id) ON UPDATE CASCADE ON DELETE CASCADE");
  });

  it("o schema do Prisma cria EXATAMENTE as mesmas colunas, índices e chaves (o SQL não diverge do código)", () => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_PRISMA} CASCADE;`, "-c", `CREATE SCHEMA ${SCHEMA_PRISMA};`]);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${SCHEMA_PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    const t = "whatsapp_modelos";
    expect(colunas(t)).toBe(colunas(t, SCHEMA_PRISMA));
    expect(indices(t)).toBe(indices(t, SCHEMA_PRISMA));
    expect(fks(t)).toBe(fks(t, SCHEMA_PRISMA));
  }, 120_000);
});
