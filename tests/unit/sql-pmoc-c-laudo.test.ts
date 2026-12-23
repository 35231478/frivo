/**
 * PMOC PR C (C3) — LAUDO DA QUALIDADE DO AR: os SQL de produção rodados de verdade num PostgreSQL descartável, POR CIMA
 * de um banco que já tem locais e a configuração do PMOC, na ordem em que vão para produção:
 *  - 2027-03-10_pmoc_c_laudo_qualidade_ar.sql (JÁ APLICADO em produção): a tabela "laudos_qualidade_ar" e UMA coluna
 *    ("pmoc_configuracoes"."dias_aviso_laudo", padrão 30);
 *  - 2027-03-11_pmoc_c_laudo_trilha.sql (decisão 6, NOVO): a trilha "laudos_qualidade_ar_historico", por cima de um
 *    banco que já tem laudos gravados (como produção hoje);
 *  - 2027-03-12_pmoc_c_laudo_trilha_arquivo.sql (decisão A, NOVO): cinco colunas opcionais na trilha (o arquivo que saiu
 *    numa troca), por cima de uma trilha que já tem linhas — que ficam como estão;
 *  - a configuração que já existe passa a ler 30 SEM nenhum UPDATE (o texto e a antecedência do plano ficam);
 *  - é idempotente (roda três vezes), inclusive com laudos já gravados;
 *  - resultado é TEXTO (sem enum); apagar o local apaga os laudos dele;
 *  - o resultado é EXATAMENTE o que o Prisma espera (comparado com `prisma db push`).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-pmoc-c-laudo
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-10_pmoc_c_laudo_qualidade_ar.sql");
const TRILHA = path.join(RAIZ, "prisma/sql/2027-03-11_pmoc_c_laudo_trilha.sql");
const ARQUIVO_ANTIGO = path.join(RAIZ, "prisma/sql/2027-03-12_pmoc_c_laudo_trilha_arquivo.sql");
/** #1436: os valores medidos do laudo (coluna) e a aprovação do mês (tabela própria) */
const VALORES = path.join(RAIZ, "prisma/sql/2027-07-04_pmoc_laudo_valores_e_aprovacao_mes.sql");
const SCHEMA = `teste_laudo_sql_${process.pid}`;
const PRISMA = `teste_laudo_sql_prisma_${process.pid}`;
const T = "laudos_qualidade_ar";

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);

/** Como já existem em produção (só o necessário), com dados gravados */
const BASE = `
  CREATE TABLE "unidades" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  INSERT INTO "unidades" VALUES ('u1', 'Sede (fictícia)'), ('u2', 'Anexo (fictício)');
  CREATE TABLE "pmoc_configuracoes" ("empresa_id" TEXT PRIMARY KEY, "dias_aviso" INTEGER NOT NULL DEFAULT 30, "texto_padrao" TEXT, "atualizado_em" TIMESTAMP(3) NOT NULL);
  INSERT INTO "pmoc_configuracoes" VALUES ('e1', 45, 'Texto da empresa (fictício)', '2026-12-20 10:00');
`;
const colunas = (schema: string, t = T) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(datetime_precision::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' ORDER BY column_name`).replaceAll(`${schema}.`, "");
const H = "laudos_qualidade_ar_historico";
const indices = (schema: string, t = T) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' ORDER BY indexname`);
const chaves = (schema: string, t = T) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass ORDER BY conname`);
const tabelas = () => sql(`SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`);
const laudo = (id: string, extra: Record<string, string> = {}) => {
  const campos = { id, empresa_id: "e1", unidade_id: "u1", data_coleta: "2027-01-10", laboratorio: "Laboratório Ar Puro (fictício)", validade: "2027-07-10",
    resultado: "CONFORME", arquivo_nome: "laudo.pdf", arquivo_tipo: "application/pdf", arquivo_tamanho: "1200", atualizado_em: "2027-01-12 10:00", ...extra };
  return sql(`INSERT INTO "${T}" (${Object.keys(campos).map((c) => `"${c}"`).join(", ")}) VALUES (${Object.values(campos).map((v) => `'${v}'`).join(", ")})
    RETURNING "conteudo" || '|' || "arquivo_pendente" || '|' || "ativo" || '|' || ("criado_em" IS NOT NULL)`);
};

describe.skipIf(!URL)("SQL de produção: PMOC PR C — laudo da qualidade do ar (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    psql(["-f", ARQUIVO]);
  }, 120_000);

  afterAll(() => {
    if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("o de 2027-03-10 cria UMA tabela e UMA coluna; a configuração que já existe lê 30 sem UPDATE; o de 2027-03-11 cria a trilha por cima, sem mexer nos laudos", () => {
    expect(tabelas()).toBe(["laudos_qualidade_ar", "pmoc_configuracoes", "unidades"].join(","));
    expect(laudo("l0")).toBe("|false|true|true");
    psql(["-f", TRILHA]);
    expect(tabelas()).toBe(["laudos_qualidade_ar", "laudos_qualidade_ar_historico", "pmoc_configuracoes", "unidades"].join(","));
    expect(sql(`SELECT concat_ws('|', "id", "resultado", "ativo") FROM "${T}"`)).toBe("l0|CONFORME|t");
    expect(sql(`SELECT count(*) FROM "${H}"`)).toBe("0");
    // decisão A: a trilha já tem linhas (como produção) quando as colunas do arquivo antigo chegam; elas ficam vazias
    sql(`INSERT INTO "${H}" ("id", "empresa_id", "laudo_id", "usuario_nome", "acao", "detalhes") VALUES ('h0', 'e1', 'l0', 'Ana (fictícia)', 'TROCOU_ARQUIVO', 'a.pdf → b.pdf')`);
    const antes = colunas(SCHEMA, H);
    psql(["-f", ARQUIVO_ANTIGO]);
    const novas = colunas(SCHEMA, H).split("\n").filter((l) => !antes.split("\n").includes(l));
    expect(novas).toEqual(["arquivo_nome text text YES - -", "arquivo_tamanho integer int4 YES - -", "arquivo_tipo text text YES - -", "chave_arquivo text text YES - -", "conteudo text text YES - -"]);
    expect(sql(`SELECT concat_ws('|', "id", "acao", "detalhes", coalesce("arquivo_nome", '-'), coalesce("chave_arquivo", '-')) FROM "${H}"`)).toBe("h0|TROCOU_ARQUIVO|a.pdf → b.pdf|-|-");
    expect(sql(`SELECT string_agg(column_name, ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'pmoc_configuracoes'`))
      .toBe("empresa_id,dias_aviso,texto_padrao,atualizado_em,dias_aviso_laudo");
    expect(sql(`SELECT concat_ws('|', "dias_aviso", "texto_padrao", "atualizado_em", "dias_aviso_laudo") FROM "pmoc_configuracoes"`))
      .toBe("45|Texto da empresa (fictício)|2026-12-20 10:00:00|30");
    expect(sql(`SELECT string_agg("id" || ':' || "nome", ',' ORDER BY "id") FROM "unidades"`)).toBe("u1:Sede (fictícia),u2:Anexo (fictício)");
  });

  it("o laudo nasce valendo, com o arquivo fora do banco (conteúdo vazio, não pendente); resultado é TEXTO", () => {
    expect(laudo("l1")).toBe("|false|true|true");
    expect(sql(`SELECT count(*) FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = '${SCHEMA}' AND t.typtype = 'e'`)).toBe("0");
    for (const campo of ["data_coleta", "validade", "laboratorio", "resultado", "arquivo_nome", "unidade_id", "empresa_id"])
      expect(() => sql(`UPDATE "${T}" SET "${campo}" = NULL WHERE "id" = 'l1'`), campo).toThrow(/null value in column/);
    expect(() => laudo("ruim", { unidade_id: "nao-existe" })).toThrow(/laudos_qualidade_ar_unidade_id_fkey/);
  });

  it("é IDEMPOTENTE: rodar de novo (três vezes) não dá erro e não muda nada — nem com laudos já gravados", () => {
    laudo("l2", { unidade_id: "u2", resultado: "NAO_CONFORME", observacao: "Fungos acima do limite" });
    const retrato = () => [tabelas(), colunas(SCHEMA), colunas(SCHEMA, "pmoc_configuracoes"), indices(SCHEMA), chaves(SCHEMA), colunas(SCHEMA, H), indices(SCHEMA, H), chaves(SCHEMA, H),
      sql(`SELECT string_agg(concat_ws('|', "id", "unidade_id", "resultado", coalesce("observacao", '-')), ';' ORDER BY "id") FROM "${T}"`),
      sql(`SELECT concat_ws('|', "dias_aviso", "dias_aviso_laudo") FROM "pmoc_configuracoes"`)].join("\n---\n");
    const antes = retrato();
    for (let i = 0; i < 3; i++) { psql(["-f", ARQUIVO]); psql(["-f", TRILHA]); psql(["-f", ARQUIVO_ANTIGO]); }
    expect(retrato()).toBe(antes);
    expect(retrato()).toContain("l2|u2|NAO_CONFORME|Fungos acima do limite");
  });

  it("a trilha: o nome de quem fez fica gravado; só aceita laudo que existe; apagar o laudo (ou o local) apaga a trilha dele", () => {
    const trilha = (id: string, laudo: string, acao: string) => sql(`INSERT INTO "${H}" ("id", "empresa_id", "laudo_id", "usuario_id", "usuario_nome", "acao", "detalhes")
      VALUES ('${id}', 'e1', '${laudo}', NULL, 'Ana (fictícia)', '${acao}', 'Validade: 10/07/2027 → 15/07/2027') RETURNING ("criado_em" IS NOT NULL)::text`);
    expect(trilha("h1", "l1", "EDITOU")).toBe("true");
    expect(trilha("h2", "l2", "TROCOU_ARQUIVO")).toBe("true");
    expect(() => trilha("h3", "nao-existe", "EDITOU")).toThrow(/laudos_qualidade_ar_historico_laudo_id_fkey/);
    expect(() => sql(`UPDATE "${H}" SET "usuario_nome" = NULL WHERE "id" = 'h1'`)).toThrow(/null value in column/);
  });

  it("apagar o LOCAL apaga os laudos dele e a trilha deles (os do outro local ficam)", () => {
    sql(`DELETE FROM "unidades" WHERE "id" = 'u1'`);
    expect(sql(`SELECT string_agg("id", ',') FROM "${T}"`)).toBe("l2");
    expect(sql(`SELECT string_agg("id", ',') FROM "${H}"`)).toBe("h2");
  });

  it("não cria enum, não apaga nem altera dado, e cada criação tem a sua guarda (cada arquivo)", () => {
    const casos = [
      // 2027-03-10 (produção): 1 tabela e 2 índices, 1 chave, 1 coluna
      { arquivo: ARQUIVO, criacoes: 3, chaves: 1, colunasNovas: 1, alteradas: [T, "pmoc_configuracoes"] },
      // 2027-03-11 (a trilha): 1 tabela e 1 índice, 1 chave, nenhuma coluna em tabela existente
      { arquivo: TRILHA, criacoes: 2, chaves: 1, colunasNovas: 0, alteradas: [H] },
      // 2027-03-12 (o arquivo antigo na trilha): só 5 colunas opcionais na trilha
      { arquivo: ARQUIVO_ANTIGO, criacoes: 0, chaves: 0, colunasNovas: 5, alteradas: [H] },
    ];
    for (const c of casos) {
      const fonte = fs.readFileSync(c.arquivo, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
      const nome = path.basename(c.arquivo);
      expect(fonte, nome).not.toMatch(/CREATE TYPE|ALTER TYPE|DROP |TRUNCATE|(?<!ON )DELETE |(?<!ON )UPDATE |ALTER COLUMN|RENAME|INSERT /);
      expect(fonte.match(/^\s*CREATE (UNIQUE )?(TABLE|INDEX)/gm) ?? [], nome).toHaveLength(c.criacoes);
      expect(fonte.match(/ADD CONSTRAINT/g) ?? [], nome).toHaveLength(c.chaves);
      // coluna nova em tabela que já tem linhas: opcional, ou com padrão
      expect(fonte, nome).not.toMatch(/ADD COLUMN IF NOT EXISTS "[^"]+" [A-Z]+ NOT NULL(?! DEFAULT)/);
      expect(fonte.match(/ADD COLUMN IF NOT EXISTS/g) ?? [], nome).toHaveLength(c.colunasNovas);
      expect(fonte.match(/IF NOT EXISTS/g), nome).toHaveLength(c.criacoes + c.chaves + c.colunasNovas);
      expect([...new Set([...fonte.matchAll(/ALTER TABLE "([^"]+)"/g)].map((m) => m[1]))].sort(), nome).toEqual([...c.alteradas].sort());
      expect(fonte, nome).toMatch(/^BEGIN;[\s\S]*COMMIT;\s*$/m);
    }
    // os já aplicados em produção não mudam: o de 2027-03-10 nunca recebe a trilha; o de 2027-03-11, o arquivo antigo
    expect(fs.readFileSync(ARQUIVO, "utf8")).not.toContain(H);
    expect(fs.readFileSync(TRILHA, "utf8")).not.toContain("chave_arquivo");
  });

  it("o resultado é EXATAMENTE o que o Prisma espera: a tabela nova e a coluna da configuração", () => {
    sql(`CREATE TABLE "pmocs" ("id" TEXT PRIMARY KEY)`); // a aprovação do mês, no mesmo arquivo, aponta para o plano
    psql(["-f", VALORES]);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    psql(["-f", VALORES]);
    for (const f of [colunas, indices, chaves]) for (const t of [T, H]) expect(f(SCHEMA, t), t).toBe(f(PRISMA, t));
    const coluna = (s: string) => colunas(s, "pmoc_configuracoes").split("\n").find((l) => l.startsWith("dias_aviso_laudo "));
    expect(coluna(SCHEMA)).toBe(coluna(PRISMA));
    expect(chaves(SCHEMA)).toContain("laudos_qualidade_ar_unidade_id_fkey FOREIGN KEY (unidade_id) REFERENCES unidades(id) ON UPDATE CASCADE ON DELETE CASCADE");
    expect(chaves(SCHEMA, H)).toContain("laudos_qualidade_ar_historico_laudo_id_fkey FOREIGN KEY (laudo_id) REFERENCES laudos_qualidade_ar(id) ON UPDATE CASCADE ON DELETE CASCADE");
  }, 180_000);
});
