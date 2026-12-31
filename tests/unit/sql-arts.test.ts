/**
 * Anotações 01/12 (D): o SQL de produção das ARTs (prisma/sql/2027-03-30_arts.sql) rodado de verdade num PostgreSQL
 * descartável — as quatro tabelas novas, as colunas novas em PMOC/orçamento/configuração, idempotente, igual ao que o
 * Prisma espera e só aditivo — e o SQL OPCIONAL que leva as ARTs digitadas para o cadastro
 * (docs/sql-opcional/arts-migrar-existentes.sql): o que ele cria, o que ele não toca e que rodar de novo não muda nada.
 *   PG_TESTE_URL="postgresql://postgres:pg@localhost:5432/frivo_teste" npx vitest run tests/unit/sql-arts
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-30_arts.sql");
/** O cliente de cada item (24/12): a coluna que veio depois */
const ITENS_CLIENTE = path.join(RAIZ, "prisma/sql/2027-07-19_art_itens_cliente.sql");
const SEM_USO = path.join(RAIZ, "prisma/sql/2027-07-22_art_sem_uso.sql");
const MIGRAR = path.join(RAIZ, "docs/sql-opcional/arts-migrar-existentes.sql");
const SCHEMA = `teste_arts_sql_${process.pid}`;
// A única empresa que o SQL opcional pode tocar (aprovado pelo dono em 03/12); "e2" é a outra, que fica como está
const ALVO = "cmpod9ukd0000txjc8guqpuuf";
const PRISMA = `teste_arts_sql_prisma_${process.pid}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

// O mínimo das tabelas de antes (só as colunas que o SQL e a migração opcional leem); dados fictícios
const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "clientes" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "tecnicos" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "unidades" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "configuracoes" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL);
  CREATE TABLE "contratos" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "cliente_id" TEXT NOT NULL, "numero" TEXT NOT NULL,
    "data_inicio" TIMESTAMP(3) NOT NULL, "data_fim" TIMESTAMP(3), "art_numero" TEXT, "art_vencimento" TIMESTAMP(3), "responsavel_tecnico_id" TEXT);
  CREATE TABLE "pmocs" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "cliente_id" TEXT NOT NULL, "data_inicio" DATE NOT NULL, "data_expiracao" DATE NOT NULL,
    "responsavel_tecnico_id" TEXT, "rt_crea" TEXT, "art_numero" TEXT, "art_arquivo" TEXT, "art_arquivo_nome" TEXT, "art_arquivo_tipo" TEXT, "art_arquivo_tamanho" INTEGER);
  CREATE TABLE "orcamentos" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "cliente_id" TEXT NOT NULL, "art_numero" TEXT);
  CREATE TABLE "perfis_acesso" ("id" TEXT PRIMARY KEY, "permissoes" JSONB NOT NULL);
  INSERT INTO "perfis_acesso" VALUES ('pf1', '{"clientes": {"visualizar": true}}');
  INSERT INTO "empresas" VALUES ('e1', 'Ventura (fictícia)'), ('e2', 'Outra (fictícia)');
  INSERT INTO "clientes" VALUES ('c1', 'Condomínio Aurora (fictício)'), ('c2', 'Hotel Brisa (fictício)'), ('c9', 'Cliente da outra (fictício)');
  INSERT INTO "tecnicos" VALUES ('t1', 'Eng. Fictício');
  INSERT INTO "configuracoes" VALUES ('cf1', 'e1');
  INSERT INTO "contratos" VALUES
    ('k1', 'e1', 'c1', 'CT-1', '2026-01-01', '2026-12-31', ' SP-100 ', '2026-12-20', 't1'),
    ('k2', 'e1', 'c1', 'CT-2', '2027-01-01', '2027-12-31', 'SP-100', NULL, NULL),
    ('k3', 'e1', 'c2', 'CT-3', '2026-03-01', NULL, 'SP-100', NULL, NULL),
    ('k4', 'e1', 'c2', 'CT-4', '2026-03-01', '2026-09-30', NULL, NULL, NULL),
    ('k9', 'e2', 'c9', 'CT-9', '2026-03-01', '2026-09-30', 'SP-100', NULL, NULL);
  INSERT INTO "pmocs" VALUES
    ('p1', 'e1', 'c1', '2027-01-01', '2027-12-31', 't1', 'CREA-SP 1', 'SP-100', 'data:application/pdf;base64,JVBERi0=', 'art.pdf', 'application/pdf', 5),
    ('p2', 'e1', 'c2', '2026-05-01', '2027-04-30', NULL, 'CREA-SP 2', 'SP-200', NULL, NULL, NULL, NULL),
    ('p3', 'e1', 'c2', '2026-05-01', '2027-04-30', NULL, NULL, NULL, NULL, NULL, NULL, NULL);
  INSERT INTO "orcamentos" VALUES ('o1', 'e1', 'c1', 'SP-100'), ('o2', 'e1', 'c2', 'SP-100'), ('o3', 'e1', 'c2', ' SP-200'), ('o9', 'e2', 'c9', 'SP-100');
`.replaceAll("'e1'", `'${ALVO}'`);
/** A PRÉVIA 1 do opcional (o SELECT com quantas linhas cada passo atinge), tirada do próprio arquivo */
const previa = () => {
  const fonte = fs.readFileSync(MIGRAR, "utf8");
  const ini = fonte.indexOf("-- PRÉVIA 1");
  const fim = fonte.indexOf("ORDER BY ordem;", ini) + "ORDER BY ordem;".length;
  return sql(fonte.slice(ini, fim)).split("\n").map((l) => l.split("|")[1]).join(",");
};
const colunas = (schema: string, t: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(numeric_precision::text, '-') || ' ' || coalesce(numeric_scale::text, '-') || ' ' || coalesce(datetime_precision::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, t: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' ORDER BY indexname`);
const chaves = (schema: string, t: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass ORDER BY conname`);
const colunasDe = (schema: string, t: string, nomes: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' AND column_name IN (${nomes}) ORDER BY column_name`);
const indicesDe = (schema: string, t: string, filtro: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' AND indexname LIKE '${filtro}' ORDER BY indexname`);
const chavesDe = (schema: string, t: string, filtro: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass AND conname LIKE '${filtro}' ORDER BY conname`);

const fotografia = () => [
  sql(`SELECT "id" || '|' || "empresa_id" || '|' || "cliente_id" || '|' || "numero" || '|' || "tipo" || '|' || coalesce("responsavel_tecnico_id", '-') || '|' || coalesce("registro_rt", '-') || '|' || coalesce("inicio"::text, '-') || '|' || coalesce("termino"::text, '-') || '|' || coalesce("arquivo_nome", '-') || '|' || "arquivo_pendente" FROM "arts" ORDER BY "id"`),
  sql(`SELECT "id" || '|' || "art_id" || '|' || coalesce("contrato_id", '-') FROM "art_itens" ORDER BY "id"`),
  sql(`SELECT "id" || '|' || coalesce("art_id", '-') FROM "pmocs" ORDER BY "id"`),
  sql(`SELECT "id" || '|' || coalesce("art_id", '-') FROM "orcamentos" ORDER BY "id"`),
].join("\n#\n");

describe.skipIf(!URL)("SQL de produção: ARTs — o cadastro único, os itens, os envios e o link de renovação (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª e 3ª vez: idempotente
    psql(["-f", ARQUIVO]);
    sql(`INSERT INTO "arts" ("id", "empresa_id", "cliente_id", "numero", "atualizado_em") VALUES ('a0', '${ALVO}', 'c1', 'ANTES-1', now());
      INSERT INTO "art_itens" ("id", "empresa_id", "art_id", "contrato_id", "atualizado_em") VALUES ('i0', '${ALVO}', 'a0', 'k4', now())`);
    psql(["-f", ITENS_CLIENTE]);
    psql(["-f", ITENS_CLIENTE]);
    psql(["-f", SEM_USO]);
    psql(["-f", SEM_USO]);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
  }, 180_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" }); });

  it("o cliente do item: só acrescenta; o item que já existia fica sem cliente (vale o da ART)", () => {
    expect(sql(`SELECT coalesce("cliente_id", 'vazio') || '|' || "contrato_id" FROM "art_itens" WHERE "id" = 'i0'`)).toBe("vazio|k4");
    expect(() => sql(`UPDATE "art_itens" SET "cliente_id" = 'nao-existe' WHERE "id" = 'i0'`)).toThrow(/art_itens_cliente_id_fkey/);
    const fonte = fs.readFileSync(ITENS_CLIENTE, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(fonte.replace(/ON (DELETE|UPDATE) CASCADE/g, "")).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|INSERT|ALTER COLUMN|CREATE TABLE)\b/i);
    sql(`DELETE FROM "arts" WHERE "id" = 'a0'`);
  });

  it("as tabelas novas são IDÊNTICAS às que o Prisma espera: colunas, tipos, padrões, índices e chaves", () => {
    for (const t of ["arts", "art_itens", "art_envios", "art_renovacoes"]) {
      expect(colunas(SCHEMA, t), t).toBe(colunas(PRISMA, t));
      expect(indices(SCHEMA, t), t).toBe(indices(PRISMA, t));
      expect(chaves(SCHEMA, t), t).toBe(chaves(PRISMA, t));
    }
  });

  it("as colunas novas de PMOC, orçamento e configuração: iguais às do Prisma, com índice e chave", () => {
    for (const t of ["pmocs", "orcamentos"]) {
      expect(colunasDe(SCHEMA, t, "'art_id'"), t).toBe(colunasDe(PRISMA, t, "'art_id'"));
      expect(indicesDe(SCHEMA, t, `${t}_art_id%`), t).toBe(indicesDe(PRISMA, t, `${t}_art_id%`));
      expect(chavesDe(SCHEMA, t, `${t}_art_id%`), t).toBe(chavesDe(PRISMA, t, `${t}_art_id%`));
      expect(chavesDe(SCHEMA, t, `${t}_art_id%`)).toMatch(/ON DELETE SET NULL/);
    }
    const cfg = "'art_renovacao_auto', 'art_aviso_dias', 'art_lembrete_dias', 'art_email_escritorio'";
    expect(colunasDe(SCHEMA, "configuracoes", cfg)).toBe(colunasDe(PRISMA, "configuracoes", cfg));
    // A configuração que já existia: renovação DESLIGADA (nada é enviado até a empresa ligar), 30 e 7 dias
    expect(sql(`SELECT "art_renovacao_auto" || '|' || "art_aviso_dias" || '|' || "art_lembrete_dias" || '|' || coalesce("art_email_escritorio", '-') FROM "configuracoes"`)).toBe("false|30|7|-");
  });

  it("número único por empresa; token único; apagar a ART solta o PMOC/orçamento e leva itens, envios e links", () => {
    const art = (id: string, empresa: string, numero: string) => sql(`INSERT INTO "arts" ("id", "empresa_id", "cliente_id", "numero", "atualizado_em") VALUES ('${id}', '${empresa}', 'c1', '${numero}', now())`);
    art("a1", ALVO, "X-1");
    expect(() => art("a2", ALVO, "X-1")).toThrow(/arts_empresa_id_numero_key/);
    art("a3", "e2", "X-1"); // outra empresa pode ter o mesmo número
    sql(`INSERT INTO "art_itens" ("id", "empresa_id", "art_id", "contrato_id", "atualizado_em") VALUES ('i1', '${ALVO}', 'a1', 'k4', now())`);
    sql(`INSERT INTO "art_envios" ("id", "empresa_id", "art_id", "art_item_id", "chave", "etapa") VALUES ('v1', '${ALVO}', 'a1', 'i1', 'item:i1|AVISO', 'AVISO')`);
    expect(() => sql(`INSERT INTO "art_envios" ("id", "empresa_id", "art_id", "chave", "etapa") VALUES ('v2', '${ALVO}', 'a1', 'item:i1|AVISO', 'AVISO')`)).toThrow(/art_envios_empresa_id_chave_key/);
    sql(`INSERT INTO "art_renovacoes" ("id", "empresa_id", "art_id", "token_hash", "expira_em") VALUES ('r1', '${ALVO}', 'a1', 'h1', now())`);
    expect(() => sql(`INSERT INTO "art_renovacoes" ("id", "empresa_id", "art_id", "token_hash", "expira_em") VALUES ('r2', '${ALVO}', 'a3', 'h1', now())`)).toThrow(/art_renovacoes_token_hash_key/);
    sql(`UPDATE "pmocs" SET "art_id" = 'a1' WHERE "id" = 'p3'`);
    sql(`UPDATE "orcamentos" SET "art_id" = 'a1' WHERE "id" = 'o2'`);
    sql(`DELETE FROM "arts" WHERE "id" = 'a1'`);
    expect(sql(`SELECT coalesce("art_id", 'null') FROM "pmocs" WHERE "id" = 'p3'`)).toBe("null");
    expect(sql(`SELECT coalesce("art_id", 'null') FROM "orcamentos" WHERE "id" = 'o2'`)).toBe("null");
    expect(sql(`SELECT count(*) FROM "art_itens"`) + sql(`SELECT count(*) FROM "art_envios"`) + sql(`SELECT count(*) FROM "art_renovacoes"`)).toBe("000");
    // O contrato apagado não apaga a ART: o item fica sem contrato
    sql(`INSERT INTO "art_itens" ("id", "empresa_id", "art_id", "contrato_id", "atualizado_em") VALUES ('i2', 'e2', 'a3', 'k9', now())`);
    expect(() => sql(`DELETE FROM "contratos" WHERE "id" = 'k9'`, SCHEMA)).not.toThrow();
    expect(sql(`SELECT coalesce("contrato_id", 'null') FROM "art_itens" WHERE "id" = 'i2'`)).toBe("null");
    sql(`DELETE FROM "arts" WHERE "id" = 'a3'`);
    sql(`INSERT INTO "contratos" VALUES ('k9', 'e2', 'c9', 'CT-9', '2026-03-01', '2026-09-30', 'SP-100', NULL, NULL)`);
  });

  it("é só aditivo: quatro tabelas novas, colunas novas só com IF NOT EXISTS, chaves guardadas, numa transação; nenhum perfil", () => {
    const fonte = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect([...fonte.matchAll(/CREATE TABLE IF NOT EXISTS "([a-z_]+)"/g)].map((m) => m[1])).toEqual(["arts", "art_itens", "art_envios", "art_renovacoes"]);
    expect(fonte.match(/CREATE TABLE/g)?.length).toBe(4);
    expect(fonte.match(/ADD COLUMN IF NOT EXISTS/g)?.length).toBe(6);
    expect(fonte.match(/ADD COLUMN/g)?.length).toBe(6);
    expect(fonte.match(/CREATE (?:UNIQUE )?INDEX/g)?.length).toBe(fonte.match(/CREATE (?:UNIQUE )?INDEX IF NOT EXISTS/g)?.length);
    expect(fonte.match(/IF NOT EXISTS \(\s*SELECT 1 FROM pg_constraint/g)?.length).toBe(14);
    expect(fonte.replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL|RESTRICT)/g, "")).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|INSERT|perfis_acesso)\b/i);
    expect(sql(`SELECT "permissoes"::text FROM "perfis_acesso"`)).toBe(`{"clientes": {"visualizar": true}}`);
    expect(fonte).toMatch(/^BEGIN;/m);
    expect(fonte).toMatch(/^COMMIT;/m);
  });

  describe("o SQL opcional: as ARTs digitadas vão para o cadastro", () => {
    let primeira = "", antes = "";
    beforeAll(() => {
      antes = previa();
      psql(["-f", MIGRAR]);
      primeira = fotografia();
      psql(["-f", MIGRAR]); // de novo: nada muda
    });

    it("rodar de novo não muda nada (idempotente)", () => {
      expect(fotografia()).toBe(primeira);
    });

    it("a PRÉVIA 1 diz quantas linhas cada passo atinge — e bate com o que o arquivo fez; depois de rodar, tudo zero", () => {
      // 1 ART do contrato (SP-100), 1 só do PMOC (SP-200), 1 arquivo levado, 2 itens (k1, k2), 2 PMOCs (p1, p2), 2 orçamentos (o1, o3)
      expect(antes).toBe("1,1,1,2,2,2");
      expect(previa()).toBe("0,0,0,0,0,0");
    });

    it("só a empresa aprovada: a outra (com o mesmo número digitado) não ganha ART, item nem vínculo", () => {
      expect(sql(`SELECT count(*) FROM "arts" WHERE "empresa_id" <> '${ALVO}'`)).toBe("0");
      expect(sql(`SELECT count(*) FROM "art_itens" WHERE "contrato_id" = 'k9'`)).toBe("0");
      expect(sql(`SELECT coalesce("art_id", '-') FROM "orcamentos" WHERE "id" = 'o9'`)).toBe("-");
      // Todo comando do arquivo (prévias e alterações) carrega o filtro
      const fonte = fs.readFileSync(MIGRAR, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
      const comandos = fonte.split(";").map((c) => c.trim()).filter((c) => /^(WITH|SELECT|INSERT|UPDATE)/.test(c));
      expect(comandos.length).toBe(9);
      for (const c of comandos) expect(c, c.slice(0, 60)).toContain(`"empresa_id" = '${ALVO}'`);
    });

    it("cada número vira UMA ART por empresa: do contrato mais recente (cliente, RT, término) ou, sem contrato, do PMOC (sem término, com o arquivo)", () => {
      const linha = (empresa: string, numero: string) => sql(`SELECT "cliente_id" || '|' || coalesce("responsavel_tecnico_id", '-') || '|' || coalesce("registro_rt", '-') || '|' || coalesce("inicio"::text, '-') || '|' || coalesce("termino"::text, '-') || '|' || coalesce("arquivo_nome", '-') || '|' || "arquivo_pendente" || '|' || "tipo" FROM "arts" WHERE "empresa_id" = '${empresa}' AND "numero" = '${numero}'`);
      // SP-100 na e1: o contrato que vence por último é o k2 (fim 2027-12-31) — cliente c1, sem RT; arquivo do PMOC p1 (mesmo cliente)
      expect(linha(ALVO, "SP-100")).toBe("c1|-|-|2027-01-01|2027-12-31|art.pdf|true|INDIVIDUAL");
      // SP-200 só existe no PMOC p2: sem término (o plano não diz quando a ART vence), com o registro do RT do plano
      expect(linha(ALVO, "SP-200")).toBe("c2|-|CREA-SP 2|2026-05-01|-|-|false|INDIVIDUAL");
      // A outra empresa, com o mesmo número, fica sem ART (o opcional é só da empresa aprovada)
      expect(linha("e2", "SP-100")).toBe("");
      expect(sql(`SELECT count(*) FROM "arts"`)).toBe("2");
      expect(sql(`SELECT "conteudo" FROM "arts" WHERE "empresa_id" = '${ALVO}' AND "numero" = 'SP-100'`)).toBe("data:application/pdf;base64,JVBERi0=");
    });

    it("os contratos do MESMO cliente ganham o item; o de outro cliente e o sem número ficam como estavam", () => {
      const itens = sql(`SELECT i."contrato_id" || '>' || a."empresa_id" || ':' || a."numero" FROM "art_itens" i JOIN "arts" a ON a."id" = i."art_id" ORDER BY i."contrato_id"`);
      expect(itens.split("\n")).toEqual([`k1>${ALVO}:SP-100`, `k2>${ALVO}:SP-100`]);
    });

    it("PMOCs e orçamentos apontam para a ART do mesmo cliente com o mesmo número; nenhuma coluna antiga muda", () => {
      expect(sql(`SELECT "id" || '|' || coalesce((SELECT "numero" FROM "arts" WHERE "id" = p."art_id"), '-') FROM "pmocs" p ORDER BY "id"`).split("\n")).toEqual(["p1|SP-100", "p2|SP-200", "p3|-"]);
      expect(sql(`SELECT "id" || '|' || coalesce((SELECT "numero" FROM "arts" WHERE "id" = o."art_id"), '-') FROM "orcamentos" o ORDER BY "id"`).split("\n")).toEqual(["o1|SP-100", "o2|-", "o3|SP-200", "o9|-"]);
      expect(sql(`SELECT '[' || "art_numero" || ']|' || coalesce("art_vencimento"::date::text, '-') FROM "contratos" WHERE "id" = 'k1'`)).toBe("[ SP-100 ]|2026-12-20");
      expect(sql(`SELECT "art_arquivo_nome" || '|' || "art_numero" FROM "pmocs" WHERE "id" = 'p1'`)).toBe("art.pdf|SP-100");
    });

    it("não apaga nada e não mexe em perfil", () => {
      const fonte = fs.readFileSync(MIGRAR, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
      expect(fonte).not.toMatch(/\b(DROP|DELETE|TRUNCATE|ALTER)\b/i);
      expect(fonte).not.toMatch(/perfis_acesso/);
      expect(fonte.match(/ON CONFLICT DO NOTHING/g)?.length).toBe(3);
      expect(fonte).toMatch(/^BEGIN;/m);
      expect(fonte).toMatch(/^COMMIT;/m);
    });
  });
});
