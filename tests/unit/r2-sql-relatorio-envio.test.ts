/**
 * Leva 05/12, PR R2: o SQL de produção do envio do relatório (prisma/sql/2027-04-14_relatorio_envio.sql) rodado de
 * verdade num PostgreSQL, TRÊS vezes, por cima de tabelas como as de hoje, com linhas fictícias:
 *  - as tabelas que já existem ficam iguais (mesmas linhas); "configuracoes" só ganha as duas colunas novas, e as linhas
 *    que já existem ficam no modo CONFERIR (nada sai sozinho) e sem mensagem própria;
 *  - cria "relatorio_links" e "relatorio_envios" vazias, com os únicos (código; link do envio; chave do automático);
 *  - as chaves: apagar a atividade apaga os links e envios dela; apagar a pessoa ou o contato só os tira;
 *  - o schema do Prisma cria EXATAMENTE as mesmas colunas, índices e chaves (o SQL não diverge do código).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/r2-sql-relatorio-envio
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-14_relatorio_envio.sql");
const SCHEMA = `teste_r2_sql_${process.pid}`;
const SCHEMA_PRISMA = `teste_r2_sql_prisma_${process.pid}`;
const EXISTENTES = ["empresas", "usuarios", "clientes", "contatos_cliente", "ordens_servico", "atividades_os"];
const NOVAS = ["relatorio_links", "relatorio_envios"];

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` },
    encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const rodar = () => psql(["-f", ARQUIVO]);
const falha = (q: string) => { try { sql(q); return "gravou"; } catch (e) { return String((e as { stderr?: string }).stderr ?? e); } };
const colunas = (t: string, schema = SCHEMA, so?: string[]) => sql(`SELECT string_agg(column_name || ':' || data_type || ':' || is_nullable || ':' || COALESCE(column_default, ''), ',' ORDER BY column_name) FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}'${so ? ` AND column_name IN (${so.map((c) => `'${c}'`).join(",")})` : ""}`, schema);
const indices = (t: string, schema = SCHEMA) => sql(`SELECT string_agg(regexp_replace(indexdef, ' ON ${schema}\\.', ' ON '), E'\\n' ORDER BY indexname) FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}'`, schema);
const fks = (t: string, schema = SCHEMA) => sql(`SELECT string_agg(conname || '=' || pg_get_constraintdef(oid), E'\\n' ORDER BY conname) FROM pg_constraint WHERE contype = 'f' AND conrelid = to_regclass('${schema}."${t}"')`, schema);
const conteudo = (t: string, cols = "t::text") => sql(`SELECT md5(COALESCE(string_agg(${cols}, '|' ORDER BY ${cols}), '')) FROM "${t}" t`);
const CONFIG_ANTES = `(t.id, t.empresa_id, t.os_numeracao)::text`;

describe.skipIf(!URL)("SQL de produção: envio do relatório ao cliente (PostgreSQL real)", () => {
  const antes: Record<string, { colunas: string; conteudo: string }> = {};
  let configAntes = "";
  let colunasConfigAntes = "";

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `CREATE SCHEMA ${SCHEMA};`]);
    sql(`
      CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
      CREATE TABLE "usuarios" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "nome" TEXT NOT NULL);
      CREATE TABLE "clientes" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "nome" TEXT NOT NULL);
      CREATE TABLE "contatos_cliente" ("id" TEXT PRIMARY KEY, "cliente_id" TEXT NOT NULL, "nome" TEXT NOT NULL);
      CREATE TABLE "ordens_servico" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "numero" TEXT NOT NULL);
      CREATE TABLE "atividades_os" ("id" TEXT PRIMARY KEY, "ordem_servico_id" TEXT NOT NULL, "empresa_id" TEXT NOT NULL, "titulo" TEXT NOT NULL);
      CREATE TABLE "configuracoes" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL UNIQUE, "os_numeracao" TEXT);
      INSERT INTO empresas VALUES ('e1', 'Empresa Fictícia'), ('e2', 'Outra Fictícia');
      INSERT INTO usuarios VALUES ('u1', 'e1', 'Ana'), ('u2', 'e1', 'Bruno');
      INSERT INTO clientes VALUES ('c1', 'e1', 'Cliente Fictício');
      INSERT INTO contatos_cliente VALUES ('k1', 'c1', 'Carla'), ('k2', 'c1', 'Davi');
      INSERT INTO ordens_servico VALUES ('o1', 'e1', 'OS-1'), ('o2', 'e2', 'OS-1');
      INSERT INTO atividades_os VALUES ('a1', 'o1', 'e1', 'Limpeza'), ('a2', 'o1', 'e1', 'Troca de filtro'), ('b1', 'o2', 'e2', 'Vazamento');
      INSERT INTO configuracoes VALUES ('g1', 'e1', 'OS-{N}'), ('g2', 'e2', NULL);
    `);
    for (const t of EXISTENTES) antes[t] = { colunas: colunas(t), conteudo: conteudo(t) };
    configAntes = conteudo("configuracoes", CONFIG_ANTES);
    colunasConfigAntes = colunas("configuracoes", SCHEMA, ["id", "empresa_id", "os_numeracao"]);
    rodar();
    rodar();
    rodar();
  });
  afterAll(() => {
    if (process.env.MANTER) return;
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("as tabelas que já existiam ficam IGUAIS; configuracoes só ganha as duas colunas, e as linhas ficam em CONFERIR", () => {
    for (const t of EXISTENTES) expect({ t, ...antes[t] }).toEqual({ t, colunas: colunas(t), conteudo: conteudo(t) });
    expect(conteudo("configuracoes", CONFIG_ANTES)).toBe(configAntes);
    expect(colunas("configuracoes", SCHEMA, ["id", "empresa_id", "os_numeracao"])).toBe(colunasConfigAntes);
    expect(sql(`SELECT string_agg(id || '=' || relatorio_envio_modo || ',' || COALESCE(relatorio_envio_mensagem, 'NULL'), ';' ORDER BY id) FROM configuracoes`)).toBe("g1=CONFERIR,NULL;g2=CONFERIR,NULL");
    expect(sql(`SELECT count(*) FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'configuracoes'`)).toBe("5");
  });

  it("as tabelas novas nascem vazias; o código é único, o link é de um envio só, o automático sai uma vez por chave", () => {
    for (const t of NOVAS) expect(sql(`SELECT count(*) FROM ${t}`)).toBe("0");
    sql(`INSERT INTO relatorio_links (id, empresa_id, atividade_id, codigo, criado_por_id) VALUES ('l1', 'e1', 'a1', 'Ab12Cd34Ef56', 'u1'), ('l2', 'e1', 'a1', 'Zz98Yy76Xx54', NULL), ('l3', 'e1', 'a2', 'Qq11Ww22Ee33', 'u2')`);
    expect(falha(`INSERT INTO relatorio_links (id, empresa_id, atividade_id, codigo) VALUES ('l9', 'e1', 'a2', 'Ab12Cd34Ef56')`)).toMatch(/relatorio_links_codigo_key/);
    expect(sql(`SELECT aberturas || ',' || (aberto_em IS NULL) || ',' || (cancelado_em IS NULL) || ',' || (criado_em IS NOT NULL) FROM relatorio_links WHERE id = 'l1'`)).toBe("0,true,true,true");
    const envio = (id: string, link: string, chave: string | null, contato: string | null = "k1", atv = "a1") =>
      `INSERT INTO relatorio_envios (id, empresa_id, ordem_servico_id, atividade_id, link_id, canal, contato_id, destino, chave_automatica, automatico, enviado_por_id) VALUES ('${id}', 'e1', 'o1', '${atv}', '${link}', 'EMAIL', ${contato ? `'${contato}'` : "NULL"}, 'carla@exemplo.com', ${chave ? `'${chave}'` : "NULL"}, ${!!chave}, ${chave ? "NULL" : "'u1'"})`;
    sql(envio("v1", "l1", "a1:k1:EMAIL"));
    sql(envio("v2", "l2", null, "k2"));
    expect(falha(envio("v3", "l1", null))).toMatch(/relatorio_envios_link_id_key/);
    expect(falha(envio("v4", "l3", "a1:k1:EMAIL", "k1", "a2"))).toMatch(/relatorio_envios_chave_automatica_key/);
    expect(sql(`SELECT situacao || ',' || automatico FROM relatorio_envios WHERE id = 'v2'`)).toBe("ENVIANDO,false");
  });

  it("as chaves: atividade inexistente é recusada; apagar a pessoa ou o contato só os tira; apagar a atividade apaga links e envios", () => {
    expect(falha(`INSERT INTO relatorio_links (id, empresa_id, atividade_id, codigo) VALUES ('l8', 'e1', 'nao-existe', 'Mm55Nn66Oo77')`)).toMatch(/relatorio_links_atividade_id_fkey/);
    sql(`DELETE FROM usuarios WHERE id = 'u1'`);
    expect(sql(`SELECT COALESCE(criado_por_id, 'NULL') FROM relatorio_links WHERE id = 'l1'`)).toBe("NULL");
    expect(sql(`SELECT COALESCE(enviado_por_id, 'NULL') FROM relatorio_envios WHERE id = 'v2'`)).toBe("NULL");
    sql(`DELETE FROM contatos_cliente WHERE id = 'k2'`);
    expect(sql(`SELECT COALESCE(contato_id, 'NULL') || ',' || destino FROM relatorio_envios WHERE id = 'v2'`)).toBe("NULL,carla@exemplo.com");
    sql(`DELETE FROM atividades_os WHERE id = 'a1'`);
    expect(sql(`SELECT count(*) FROM relatorio_links WHERE atividade_id = 'a1'`)).toBe("0");
    expect(sql(`SELECT count(*) FROM relatorio_envios`)).toBe("0");
    expect(sql(`SELECT count(*) FROM relatorio_links`)).toBe("1"); // o da outra atividade fica
  });

  it("o schema do Prisma cria EXATAMENTE as mesmas colunas, índices e chaves (o SQL não diverge do código)", () => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_PRISMA} CASCADE;`, "-c", `CREATE SCHEMA ${SCHEMA_PRISMA};`]);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${SCHEMA_PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    for (const t of NOVAS) {
      expect({ t, c: colunas(t) }).toEqual({ t, c: colunas(t, SCHEMA_PRISMA) });
      expect({ t, i: indices(t) }).toEqual({ t, i: indices(t, SCHEMA_PRISMA) });
      expect({ t, f: fks(t) }).toEqual({ t, f: fks(t, SCHEMA_PRISMA) });
    }
    const novasConfig = ["relatorio_envio_modo", "relatorio_envio_mensagem"];
    expect(colunas("configuracoes", SCHEMA, novasConfig)).toBe(colunas("configuracoes", SCHEMA_PRISMA, novasConfig));
  }, 180_000);
});
