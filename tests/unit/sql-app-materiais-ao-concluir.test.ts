/**
 * A17 — Materiais no Concluir: os DOIS arquivos de SQL de produção rodados de verdade num PostgreSQL descartável.
 * Produção simulada = o schema de hoje SEM as três colunas desta leva, com dados fictícios de duas empresas.
 *  - 2027-04-18_app_materiais_ao_concluir.sql: só aditivo (ADD COLUMN IF NOT EXISTS), idempotente (roda 2×); as
 *    linhas que já existem ficam com o tipo VAZIO (= Opcional, não trava), sem "Não usei material" e "Do cliente" falso;
 *  - 2027-04-18_app_materiais_ao_concluir_preencher.sql: um UPDATE só nas linhas vazias (aba Materiais ligada →
 *    OBRIGATORIO; desligada → NAO_USA), não troca a escolha já gravada, roda 2× sem mudar nada;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/sql-app-materiais-ao-concluir --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const COLUNAS = path.join(RAIZ, "prisma/sql/2027-04-18_app_materiais_ao_concluir.sql");
const PREENCHER = path.join(RAIZ, "prisma/sql/2027-04-18_app_materiais_ao_concluir_preencher.sql");
const SCHEMA = `teste_a17_mat_concluir_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const modoDe = (id: string) => sql(`SELECT coalesce("materiais_ao_concluir", '(vazio)') FROM "tipos_os" WHERE "id" = '${id}'`);
const fonte = (arquivo: string) => readFileSync(arquivo, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");

describe.skipIf(!URL)("SQL de produção A17: materiais ao concluir (PostgreSQL real)", () => {
  let depoisDaColuna = "";
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // Produção HOJE: sem as três colunas
    sql(`ALTER TABLE "tipos_os" DROP COLUMN "materiais_ao_concluir";
         ALTER TABLE "atividades_os" DROP COLUMN "sem_material_por_id", DROP COLUMN "sem_material_em";
         ALTER TABLE "atividade_materiais" DROP COLUMN "do_cliente";`);
    // Dados fictícios: as empresas de verdade; a OS e a atividade com as chaves estrangeiras desligadas só para semear
    // (o que importa aqui são as colunas)
    sql(`INSERT INTO "empresas" ("id", "nome", "cnpj", "email", "atualizado_em") VALUES
      ('e1', 'Clima (fictícia)', '12.345.678/0001-90', 'e1@x.exemplo', now()), ('e2', 'Outra (fictícia)', '98.765.432/0001-10', 'e2@x.exemplo', now())`);
    sql(`SET session_replication_role = replica;
      INSERT INTO "tipos_os" ("id", "empresa_id", "nome", "aba_materiais") VALUES
        ('tPrev', 'e1', 'Preventiva', true), ('tVist', 'e1', 'Vistoria', false), ('tOutra', 'e2', 'Corretiva', true);
      INSERT INTO "atividades_os" ("id", "empresa_id", "ordem_servico_id", "titulo", "atualizado_em") VALUES ('a1', 'e1', 'os1', 'Preventiva', now());
      INSERT INTO "atividade_materiais" ("id", "empresa_id", "ordem_servico_id", "atividade_id", "descricao", "quantidade", "client_id", "atualizado_em")
        VALUES ('m1', 'e1', 'os1', 'a1', 'Fita PVC', 2, 'c1', now());`);
    psql(["-f", COLUNAS]);
    psql(["-f", COLUNAS]); // 2ª vez: idempotente
    depoisDaColuna = ["tPrev", "tVist", "tOutra"].map(modoDe).join(",");
    // A empresa e2 escolhe Opcional ANTES do preenchimento: o preenchimento não troca
    sql(`UPDATE "tipos_os" SET "materiais_ao_concluir" = 'OPCIONAL' WHERE "id" = 'tOutra'`);
    psql(["-f", PREENCHER]);
    // Depois da 1ª rodada, a empresa e1 muda a Preventiva para Não usa: a 2ª rodada não desfaz
    sql(`UPDATE "tipos_os" SET "materiais_ao_concluir" = 'NAO_USA' WHERE "id" = 'tPrev'`);
    psql(["-f", PREENCHER]);
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("o arquivo das colunas deixa as linhas existentes como eram: tipo vazio (= Opcional), sem 'Não usei material', Do cliente falso", () => {
    expect(depoisDaColuna).toBe("(vazio),(vazio),(vazio)");
    expect(sql(`SELECT coalesce("sem_material_por_id", '-') || '|' || coalesce("sem_material_em"::text, '-') FROM "atividades_os" WHERE "id" = 'a1'`)).toBe("-|-");
    expect(sql(`SELECT "do_cliente" FROM "atividade_materiais" WHERE "id" = 'm1'`)).toBe("f");
  });

  it("o preenchimento: aba Materiais ligada → OBRIGATORIO, desligada → NAO_USA; a escolha já gravada fica", () => {
    expect(modoDe("tVist")).toBe("NAO_USA");
    expect(modoDe("tOutra")).toBe("OPCIONAL");
    // A Preventiva foi OBRIGATORIO na 1ª rodada; mudada depois para NAO_USA, a 2ª rodada não desfaz
    expect(modoDe("tPrev")).toBe("NAO_USA");
    sql(`INSERT INTO "tipos_os" ("id", "empresa_id", "nome", "aba_materiais") VALUES ('tNovo', 'e1', 'Instalação', true)`);
    psql(["-f", PREENCHER]);
    expect(modoDe("tNovo")).toBe("OBRIGATORIO");
    expect(modoDe("tPrev")).toBe("NAO_USA");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });

  it("o das colunas é só aditivo (ADD COLUMN IF NOT EXISTS, numa transação, sem UPDATE/DELETE/DROP)", () => {
    const f = fonte(COLUNAS);
    expect(f).toMatch(/BEGIN;[\s\S]*COMMIT;/);
    expect(f).not.toMatch(/\bDROP\b|\bDELETE\b|\bTRUNCATE\b|\bUPDATE\b|ALTER COLUMN|CREATE TYPE/i);
    const adds = f.match(/ADD COLUMN[^;]*;/g) ?? [];
    expect(adds).toHaveLength(4);
    for (const a of adds) expect(a).toMatch(/ADD COLUMN IF NOT EXISTS/);
  });

  it("o de preenchimento é um UPDATE só, em tipos_os, só onde a coluna está vazia", () => {
    const f = fonte(PREENCHER);
    expect(f).toMatch(/BEGIN;[\s\S]*COMMIT;/);
    expect(f).not.toMatch(/\bDROP\b|\bDELETE\b|\bTRUNCATE\b|\bALTER\b|\bINSERT\b/i);
    const updates = f.match(/UPDATE[\s\S]*?;/g) ?? [];
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatch(/^UPDATE "tipos_os"/);
    expect(updates[0]).toMatch(/WHERE "materiais_ao_concluir" IS NULL/);
  });
});
