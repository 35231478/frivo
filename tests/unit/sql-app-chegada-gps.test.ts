/**
 * SEGUNDA RODADA DO APP, item 5 (chegada pelo GPS): o SQL de produção (prisma/sql/2027-04-21_app_chegada_gps.sql)
 * rodado de verdade num PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem as colunas
 * novas), com linhas:
 *  - idempotente (roda duas vezes; o que o sistema gravou entre uma rodada e outra não é desfeito);
 *  - a empresa que já existe fica com o raio de 150 m e o rastreamento DELA como estava (desligado continua desligado);
 *  - a unidade que já existe fica com a latitude/longitude dela e a origem vazia (= do cadastro);
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio; colunas de SQL posteriores, se houver, ficam
 *    de fora pelo filtro DEPOIS).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/sql-app-chegada-gps
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-21_app_chegada_gps.sql");
const SCHEMA = `teste_sql_chegada_gps_${process.pid}`;
/** Colunas que SQLs posteriores a este acrescentarem nestas tabelas (o migrate diff as ignora). Hoje: nenhuma. */
const DEPOIS = null as RegExp | null;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL de produção da chegada pelo GPS: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, DROP, TRUNCATE, enum, chave ou mudança de coluna existente", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    expect(corpo).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|CREATE TYPE|ALTER TYPE|ALTER COLUMN|RENAME|CONSTRAINT|CREATE TABLE)\b/i);
  });
  it("as cinco colunas novas, todas com IF NOT EXISTS", () => {
    expect(corpo).toContain(`ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_raio_chegada_m" INTEGER NOT NULL DEFAULT 150;`);
    expect(corpo).toContain(`ALTER TABLE "unidades" ADD COLUMN IF NOT EXISTS "posicao_origem" TEXT;`);
    expect(corpo).toContain(`ALTER TABLE "unidades" ADD COLUMN IF NOT EXISTS "posicao_registrada_em" TIMESTAMP(3);`);
    expect(corpo).toContain(`ALTER TABLE "unidades" ADD COLUMN IF NOT EXISTS "posicao_registrada_por_id" TEXT;`);
    expect(corpo).toContain(`ALTER TABLE "unidades" ADD COLUMN IF NOT EXISTS "posicao_precisao_m" DOUBLE PRECISION;`);
    expect(corpo.match(/ALTER TABLE/g)).toHaveLength(5);
    for (const l of corpo.split("\n").filter((x) => /ALTER TABLE/.test(x))) expect(l).toMatch(/ADD COLUMN IF NOT EXISTS/);
  });
  it("o schema do Prisma aponta para as mesmas colunas", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/appRaioChegadaM\s+Int\s+@default\(150\) @map\("app_raio_chegada_m"\)/);
    expect(schema).toMatch(/posicaoOrigem\s+String\?\s+@map\("posicao_origem"\)/);
    expect(schema).toMatch(/posicaoRegistradaEm\s+DateTime\?\s+@map\("posicao_registrada_em"\)/);
    expect(schema).toMatch(/posicaoRegistradaPorId\s+String\?\s+@map\("posicao_registrada_por_id"\)/);
    expect(schema).toMatch(/posicaoPrecisaoM\s+Float\?\s+@map\("posicao_precisao_m"\)/);
  });
});

describe.skipIf(!URL)("SQL de produção da chegada pelo GPS (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem o que este SQL cria
    sql(`
      ALTER TABLE configuracoes DROP COLUMN app_raio_chegada_m;
      ALTER TABLE unidades DROP COLUMN posicao_origem, DROP COLUMN posicao_registrada_em, DROP COLUMN posicao_registrada_por_id, DROP COLUMN posicao_precisao_m;
    `);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e2', 'Outra (fictícia)', '45.723.174/0002-00', 'e2@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id, app_rastrear_localizacao) VALUES ('cfg1', 'e1', true), ('cfg2', 'e2', false);
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, atualizado_em) VALUES ('c1', 'e1', 'Cliente (fictício)', '1', now());
      INSERT INTO unidades (id, empresa_id, cliente_id, nome, latitude, longitude, atualizado_em) VALUES ('unCom', 'e1', 'c1', 'Matriz', -23.5, -46.6, now());
      INSERT INTO unidades (id, empresa_id, cliente_id, nome, atualizado_em) VALUES ('unSem', 'e1', 'c1', 'Filial', now());
    `);
    rodar();
    // entre uma rodada e outra: a empresa mudou o raio e o app gravou a posição de uma unidade sem posição
    sql(`
      UPDATE configuracoes SET app_raio_chegada_m = 300 WHERE id = 'cfg1';
      UPDATE unidades SET latitude = -23.56, longitude = -46.65, posicao_origem = 'CHEGADA_APP', posicao_registrada_em = now(), posicao_registrada_por_id = 'u1', posicao_precisao_m = 12 WHERE id = 'unSem';
    `);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("a empresa que já existia fica com o raio de 150 e o rastreamento dela como estava", () => {
    expect(sql(`SELECT app_raio_chegada_m || ' ' || app_rastrear_localizacao FROM configuracoes WHERE id = 'cfg2'`)).toBe("150 false");
    expect(sql(`SELECT column_default || ' ' || is_nullable FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'configuracoes' AND column_name = 'app_raio_chegada_m'`)).toBe("150 NO");
  });
  it("a unidade que já existia fica com a posição dela e a origem vazia (= do cadastro)", () => {
    expect(sql(`SELECT latitude || ' ' || longitude || ' ' || coalesce(posicao_origem, '-') || ' ' || (posicao_registrada_em IS NULL) || ' ' || coalesce(posicao_registrada_por_id, '-') || ' ' || (posicao_precisao_m IS NULL) FROM unidades WHERE id = 'unCom'`))
      .toBe("-23.5 -46.6 - true - true");
  });
  it("rodar de novo não desfaz o que foi gravado entre as rodadas", () => {
    expect(sql(`SELECT app_raio_chegada_m || ' ' || app_rastrear_localizacao FROM configuracoes WHERE id = 'cfg1'`)).toBe("300 true");
    expect(sql(`SELECT latitude || ' ' || posicao_origem || ' ' || posicao_registrada_por_id || ' ' || posicao_precisao_m FROM unidades WHERE id = 'unSem'`)).toBe("-23.56 CHEGADA_APP u1 12");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    const linhas = diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--") && !(DEPOIS && DEPOIS.test(l)));
    expect(linhas).toEqual([]);
  });
});
