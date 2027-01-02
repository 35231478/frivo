/**
 * SEGUNDA RODADA DO APP, item 12 (A30+A31): o SQL de produção (prisma/sql/2027-04-26_app_unidade_externa.sql) rodado
 * de verdade num PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem as colunas novas),
 * com linhas:
 *  - idempotente (roda duas vezes; o que o sistema gravou entre uma rodada e outra não é desfeito);
 *  - o equipamento que já existe fica com as colunas de texto vazias e a lista de fotos vazia, e nada mais muda nele;
 *  - a empresa que já existe fica com a coluna da configuração vazia (= o padrão de fábrica do código);
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/postgres" npx vitest run tests/unit/sql-app-unidade-externa
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-26_app_unidade_externa.sql");
const SCHEMA = `teste_sql_a30_unidade_externa_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL de produção A30+A31: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, DROP, TRUNCATE, INSERT, enum ou mudança de coluna existente", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    expect(corpo).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|INSERT|CREATE TYPE|ALTER TYPE|ALTER COLUMN|RENAME|CREATE TABLE)\b/i);
  });
  it("só colunas novas, todas com IF NOT EXISTS: 4 em equipamentos e 1 em configuracoes", () => {
    const linhas = corpo.split("\n").filter((l) => /ALTER TABLE/.test(l));
    expect(linhas).toHaveLength(5);
    for (const l of linhas) expect(l).toMatch(/^ALTER TABLE "(equipamentos|configuracoes)" ADD COLUMN IF NOT EXISTS "[a-z_]+" /);
    expect(corpo).toContain(`ALTER TABLE "equipamentos" ADD COLUMN IF NOT EXISTS "externa_fotos" TEXT[] DEFAULT ARRAY[]::TEXT[];`);
    expect(corpo).toContain(`ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_locais_externa" JSONB;`);
  });
  it("o schema do Prisma aponta para as mesmas colunas", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/externaCapacidade\s+String\?\s+@map\("externa_capacidade"\)/);
    expect(schema).toMatch(/externaFluido\s+String\?\s+@map\("externa_fluido"\)/);
    expect(schema).toMatch(/externaTensao\s+String\?\s+@map\("externa_tensao"\)/);
    expect(schema).toMatch(/externaFotos\s+String\[\]\s+@default\(\[\]\)\s+@map\("externa_fotos"\)/);
    expect(schema).toMatch(/appLocaisExterna\s+Json\?\s+@map\("app_locais_externa"\)/);
  });
});

describe.skipIf(!URL)("SQL de produção A30+A31: unidade externa depois do cadastro (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem o que este SQL cria
    sql(`
      ALTER TABLE equipamentos DROP COLUMN externa_capacidade, DROP COLUMN externa_fluido, DROP COLUMN externa_tensao, DROP COLUMN externa_fotos;
      ALTER TABLE configuracoes DROP COLUMN app_locais_externa;
    `);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id, app_lancar_despesas) VALUES ('cfg1', 'e1', false);
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, atualizado_em) VALUES ('c1', 'e1', 'Cliente (fictício)', '1', now());
      INSERT INTO unidades (id, empresa_id, cliente_id, nome, atualizado_em) VALUES ('un1', 'e1', 'c1', 'Matriz (fictícia)', now());
      INSERT INTO equipamentos (id, empresa_id, unidade_id, tipo, marca, modelo, fotos, externa_marca, externa_local, atualizado_em)
        VALUES ('eq1', 'e1', 'un1', 'AR_CONDICIONADO_SPLIT', 'Marca Fria', 'MF-12', ARRAY['data:image/png;base64,AAA'], 'Marca Fria', 'Telhado', now());
      INSERT INTO equipamentos (id, empresa_id, unidade_id, tipo, marca, modelo, ligada_a_id, atualizado_em)
        VALUES ('eq2', 'e1', 'un1', 'CONDENSADORA', 'Marca Fria', 'CD-48', NULL, now());
    `);
    rodar();
    // entre uma rodada e outra o técnico gravou a unidade externa e a empresa as opções do Local
    sql(`
      UPDATE equipamentos SET externa_capacidade = '24000 BTU/h', externa_fluido = 'R410A', externa_tensao = '220V', externa_fotos = ARRAY['arquivo:x'] WHERE id = 'eq1';
      UPDATE configuracoes SET app_locais_externa = '["Laje"]' WHERE id = 'cfg1';
    `);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("o equipamento que já existia: as colunas novas vazias (as fotos, lista vazia) e o resto como estava", () => {
    expect(sql(`SELECT coalesce(externa_capacidade, '-') || ' ' || coalesce(externa_fluido, '-') || ' ' || coalesce(externa_tensao, '-') || ' ' || cardinality(externa_fotos) || ' ' || marca || ' ' || modelo || ' ' || coalesce(ligada_a_id, '-') FROM equipamentos WHERE id = 'eq2'`))
      .toBe("- - - 0 Marca Fria CD-48 -");
    expect(sql(`SELECT cardinality(fotos) || ' ' || externa_marca || ' ' || externa_local FROM equipamentos WHERE id = 'eq1'`)).toBe("1 Marca Fria Telhado");
    expect(sql(`SELECT coalesce(column_default, '-') || ' ' || is_nullable FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = 'equipamentos' AND column_name = 'externa_fotos'`))
      .toBe("ARRAY[]::text[] YES");
  });
  it("a empresa que já existia fica com a coluna vazia (= padrão de fábrica) e o resto como estava; rodar de novo não desfaz nada", () => {
    expect(sql(`SELECT app_locais_externa::text || ' ' || app_lancar_despesas FROM configuracoes WHERE id = 'cfg1'`)).toBe(`["Laje"] false`);
    expect(sql(`SELECT externa_capacidade || ' ' || externa_fluido || ' ' || externa_tensao || ' ' || array_to_string(externa_fotos, ',') FROM equipamentos WHERE id = 'eq1'`))
      .toBe("24000 BTU/h R410A 220V arquivo:x");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
