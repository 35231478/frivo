/**
 * LISTA NACIONAL DE MUNICÍPIOS (IBGE) — os três arquivos de produção rodados de verdade num PostgreSQL descartável,
 * POR CIMA do banco como está (empresas, clientes, locais e regras de ISS já cadastrados):
 *  - 2027-05-06_municipios_ibge.sql: cria a tabela "municipios" (vazia) e a coluna opcional "codigo_ibge" em empresas,
 *    clientes e unidades — e mais nada; idempotente; igual ao que o Prisma espera (`prisma db push`);
 *  - a tabela, o próprio sistema preenche (garantirTabelaMunicipios, a partir de lib/municipios/lista-ibge.json): 5.571
 *    municípios, idempotente; o "nome_busca" de cada um é o normalizarNome do nome — e o mesmo que o SQL do
 *    preenchimento calcula. Não há carga manual;
 *  - 2027-05-06_municipios_ibge_preencher.sql: só grava o código onde ele está vazio e a cidade + UF estão na lista;
 *    não muda nome, UF nem nada mais; idempotente; as consultas de conferência (casam / não casam) dão o esperado.
 *
 *   PG_TESTE_URL="postgresql://ci:ci@localhost:5432/ci" npx vitest run tests/unit/sql-municipios-ibge
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { normalizarNome } from "@/lib/nfse/municipio";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000 });
const RAIZ = path.resolve(__dirname, "../..");
const arq = (n: string) => path.join(RAIZ, "prisma/sql", n);
const TABELA = arq("2027-05-06_municipios_ibge.sql");
const PREENCHER = arq("2027-05-06_municipios_ibge_preencher.sql");
const ISS = arq("2027-03-29_iss_municipios.sql");
const SCHEMA = `teste_sql_mun_ibge_${process.pid}`;
const PRISMA = `teste_sql_mun_ibge_prisma_${process.pid}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024,
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const colunas = (schema: string, tabela: string, so?: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(column_default, '-') || ' ' || coalesce(character_maximum_length::text, '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${tabela}' ${so ? `AND column_name = '${so}'` : ""} ORDER BY column_name`).replaceAll(`${schema}.`, "");
const indices = (schema: string, tabela: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${tabela}' ORDER BY indexname`);
const chaves = (schema: string, tabela: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${tabela}'::regclass ORDER BY conname`);
const tabelas = () => sql(`SELECT string_agg(table_name, ',' ORDER BY table_name) FROM information_schema.tables WHERE table_schema = '${SCHEMA}'`).split(",");
const linhas = (tabela: string, cols = "*") => sql(`SELECT string_agg(t::text, ';' ORDER BY t::text) FROM (SELECT ${cols} FROM "${tabela}") t`);

/** O banco hoje: empresas, clientes e locais com cidade digitada (com e sem acento, outra caixa, grafia errada) */
const BASE = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL, "cidade" TEXT, "estado" TEXT);
  CREATE TABLE "clientes" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL REFERENCES "empresas"("id"), "cidade" TEXT, "estado" TEXT);
  CREATE TABLE "unidades" ("id" TEXT PRIMARY KEY, "cliente_id" TEXT NOT NULL REFERENCES "clientes"("id"), "cidade" TEXT, "estado" TEXT);
  INSERT INTO "empresas" VALUES ('e1', 'Polar', 'Goiânia', 'GO'), ('e2', 'Gelo Sul', 'sao jose dos campos', 'sp'), ('e3', 'Sem cidade', NULL, NULL);
  INSERT INTO "clientes" VALUES ('c1', 'e1', 'OLHOS-D''ÁGUA', 'MG'), ('c2', 'e1', 'Goiania ', 'GO'), ('c3', 'e1', 'Goianía', 'SP'),
    ('c4', 'e2', 'Cidade Que Não Existe', 'SP'), ('c5', 'e2', '', NULL), ('c6', 'e2', 'Brasília', 'DF');
  INSERT INTO "unidades" VALUES ('u1', 'c1', 'Lauro Muller', 'SC'), ('u2', 'c1', 'Fernando de Noronha', 'PE'), ('u3', 'c2', 'Florínia', 'SP');
`;
const TABELAS_ANTES = ["clientes", "empresas", "iss_municipios", "unidades"];

describe.skipIf(!URL)("SQL de produção: lista nacional de municípios (PostgreSQL real)", () => {
  let antesLinhas: Record<string, string> = {};
  let antesEndereco: Record<string, string> = {};
  let antesRegras = "";
  const REGRA_SEM_CODIGO = `"id", "empresa_id", "uf", "cidade", "chave", "aliquota_iss", "iss_retido", "observacao"`;

  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
    sql(BASE);
    psql(["-f", ISS]);
    sql(`INSERT INTO "iss_municipios" ("id", "empresa_id", "uf", "cidade", "chave", "aliquota_iss", "atualizado_em") VALUES
      ('r1', 'e1', 'GO', 'Goiânia', 'GO|goiania', 2.5, now()), ('r2', 'e1', 'SP', 'Sao Jose dos Campos', 'SP|sao jose dos campos', NULL, now()),
      ('r3', 'e2', 'SP', 'Lugar Nenhum', 'SP|lugar nenhum', NULL, now())`);
    antesLinhas = Object.fromEntries(TABELAS_ANTES.map((t) => [t, linhas(t)]));
    antesEndereco = Object.fromEntries(["empresas", "clientes", "unidades"].map((t) => [t, linhas(t, `"id", "cidade", "estado"`)]));
    antesRegras = linhas("iss_municipios", REGRA_SEM_CODIGO);
    psql(["-f", TABELA]);
  }, 180_000);

  afterAll(() => {
    if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  describe("1. a tabela e as colunas (aditivo)", () => {
    it("cria a tabela 'municipios', vazia, e a coluna opcional 'codigo_ibge' (vazia) em empresas, clientes e unidades — nenhuma linha muda", () => {
      expect(tabelas()).toEqual([...TABELAS_ANTES, "municipios"].sort());
      expect(sql(`SELECT count(*) FROM "municipios"`)).toBe("0");
      for (const t of ["empresas", "clientes", "unidades"]) {
        expect(colunas(SCHEMA, t, "codigo_ibge")).toBe("codigo_ibge character varying varchar YES - 7");
        expect(sql(`SELECT count("codigo_ibge") FROM "${t}"`)).toBe("0");
        expect(linhas(t, `"id", "cidade", "estado"`)).toBe(antesEndereco[t]);
      }
      // as regras de ISS não mudam nada
      expect(linhas("iss_municipios")).toBe(antesLinhas.iss_municipios);
    });

    it("o arquivo só ACRESCENTA (sem apagar, alterar coluna, preencher ou criar enum)", () => {
      const fonte = fs.readFileSync(TABELA, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
      expect(fonte).not.toMatch(/CREATE TYPE|ALTER TYPE|DROP |TRUNCATE|DELETE FROM|UPDATE "|ALTER COLUMN|RENAME|INSERT /);
      expect(fonte.match(/CREATE TABLE IF NOT EXISTS "municipios"/g)).toHaveLength(1);
      expect(fonte.match(/ADD COLUMN IF NOT EXISTS "codigo_ibge" VARCHAR\(7\);/g)).toHaveLength(3);
      expect(fonte).not.toMatch(/NOT NULL[^,\n]*;\s*$|REFERENCES/m);
      expect(fonte).toMatch(/^BEGIN;[\s\S]*COMMIT;\s*$/m);
    });

    it("é IDEMPOTENTE: rodar de novo não dá erro e não muda nada", () => {
      const antes = TABELAS_ANTES.concat("municipios").map((t) => `${colunas(SCHEMA, t)}\n${indices(SCHEMA, t)}\n${linhas(t)}`).join("\n");
      for (let i = 0; i < 2; i++) psql(["-f", TABELA]);
      expect(TABELAS_ANTES.concat("municipios").map((t) => `${colunas(SCHEMA, t)}\n${indices(SCHEMA, t)}\n${linhas(t)}`).join("\n")).toBe(antes);
    });

    it("dá EXATAMENTE o que o Prisma espera (comparado com `prisma db push`)", () => {
      const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${PRISMA}`;
      execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
      expect(colunas(SCHEMA, "municipios")).toBe(colunas(PRISMA, "municipios"));
      expect(indices(SCHEMA, "municipios")).toBe(indices(PRISMA, "municipios"));
      expect(chaves(SCHEMA, "municipios")).toBe(chaves(PRISMA, "municipios"));
      for (const t of ["empresas", "clientes", "unidades"]) expect(colunas(SCHEMA, t, "codigo_ibge")).toBe(colunas(PRISMA, t, "codigo_ibge"));
    });
  });

  describe("2. o próprio sistema preenche a tabela (sem carga manual)", () => {
    let db: any;
    const rodadas: { antes: number; inseridos: number; total: number }[] = [];
    beforeAll(async () => {
      const { PrismaClient } = await import("@prisma/client");
      db = new PrismaClient({ datasourceUrl: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${SCHEMA}` });
      const { garantirTabelaMunicipios } = await import("@/lib/municipios/municipios-server");
      rodadas.push(await garantirTabelaMunicipios(db), await garantirTabelaMunicipios(db));
    }, 120_000);
    afterAll(async () => { await db?.$disconnect(); });

    it("a primeira rodada insere a lista inteira; a segunda só conta (idempotente)", () => {
      expect(rodadas).toEqual([{ antes: 0, inseridos: 5571, total: 5571 }, { antes: 5571, inseridos: 0, total: 5571 }]);
    });

    it("tabela incompleta: insere só o que falta e não muda o que já está lá", async () => {
      const { garantirTabelaMunicipios } = await import("@/lib/municipios/municipios-server");
      sql(`DELETE FROM "municipios" WHERE "codigo_ibge" IN ('5208707', '5300108')`);
      sql(`UPDATE "municipios" SET "nome" = 'Nome Mexido' WHERE "codigo_ibge" = '3550308'`);
      expect(await garantirTabelaMunicipios(db)).toEqual({ antes: 5569, inseridos: 2, total: 5571 });
      expect(sql(`SELECT "nome" FROM "municipios" WHERE "codigo_ibge" = '3550308'`)).toBe("Nome Mexido");
      sql(`UPDATE "municipios" SET "nome" = 'São Paulo' WHERE "codigo_ibge" = '3550308'`);
    });

    it("5.571 municípios: 7 dígitos, sem repetir, a UF bate com o código, o nome é único na UF", () => {
      expect(sql(`SELECT count(*) FROM "municipios"`)).toBe("5571");
      expect(sql(`SELECT count(*) FROM "municipios" WHERE "codigo_ibge" !~ '^[0-9]{7}$' OR "uf" !~ '^[A-Z]{2}$'`)).toBe("0");
      expect(sql(`SELECT count(DISTINCT "uf") FROM "municipios"`)).toBe("27");
      // os 2 primeiros dígitos são o estado (11 = RO … 53 = DF)
      expect(sql(`SELECT count(DISTINCT left("codigo_ibge", 2) || "uf") FROM "municipios"`)).toBe("27");
      expect(sql(`SELECT string_agg("uf" || ' ' || n, ', ' ORDER BY "uf") FROM (SELECT "uf", count(*) n FROM "municipios" WHERE "uf" IN ('SP', 'MG', 'DF', 'MT') GROUP BY "uf") t`))
        .toBe("DF 1, MG 853, MT 142, SP 645");
    });

    it("as cidades de referência: capitais, Brasília, Fernando de Noronha, a mais nova (Boa Esperança do Norte) e a grafia oficial", () => {
      expect(sql(`SELECT string_agg("codigo_ibge" || ' ' || "nome" || '/' || "uf", '; ' ORDER BY "codigo_ibge") FROM "municipios"
        WHERE "codigo_ibge" IN ('3550308', '5300108', '2605459', '5101837', '5208707', '4209607', '3145455')`))
        .toBe("2605459 Fernando de Noronha/PE; 3145455 Olhos-d'Água/MG; 3550308 São Paulo/SP; 4209607 Lauro Müller/SC; 5101837 Boa Esperança do Norte/MT; 5208707 Goiânia/GO; 5300108 Brasília/DF");
    });

    it("o nome_busca de cada município é o normalizarNome do sistema — e o mesmo que o SQL do preenchimento calcula", () => {
      const todos = sql(`SELECT "nome" || '|' || "nome_busca" FROM "municipios"`).split("\n");
      expect(todos).toHaveLength(5571);
      const errados = todos.map((l) => l.split("|")).filter(([nome, busca]) => normalizarNome(nome) !== busca);
      expect(errados).toEqual([]);
      // a normalização do arquivo de preenchimento, aplicada ao nome oficial, dá o nome_busca de todos
      const expr = fs.readFileSync(PREENCHER, "utf8").match(/btrim\(regexp_replace\(lower\(translate\(e\."cidade",[\s\S]*?'g'\)\)/)![0].replace('e."cidade"', '"nome"');
      expect(sql(`SELECT count(*) FROM "municipios" WHERE ${expr} <> "nome_busca"`)).toBe("0");
    });

    it("não mexeu nos cadastros", () => {
      for (const t of ["empresas", "clientes", "unidades"]) expect(sql(`SELECT count("codigo_ibge") FROM "${t}"`)).toBe("0");
      expect(linhas("iss_municipios")).toBe(antesLinhas.iss_municipios);
    });
  });

  describe("3. o preenchimento dos cadastros que já existem", () => {
    /** A consulta comentada do arquivo (as linhas "-- " entre o começo e o fim dela), como o coordenador roda */
    const consulta = (inicio: string, fim: string) => {
      const l = fs.readFileSync(PREENCHER, "utf8").split("\n");
      const a = l.findIndex((x) => x.startsWith(`-- ${inicio}`));
      const b = l.findIndex((x, i) => i >= a && x.includes(fim));
      return l.slice(a, b + 1).map((x) => x.replace(/^-- ?/, "")).join("\n");
    };
    const conferenciaB = () => sql(consulta("WITH enderecos AS (", "ORDER BY tabela;"));
    let antesDoUpdate = "";
    beforeAll(() => { antesDoUpdate = conferenciaB(); psql(["-f", PREENCHER]); }, 120_000);

    it("conferência B: antes, quantos casam e quantos não casam; depois, os que casavam ficam com o código", () => {
      // tabela | com cidade | já com código | casam | não casam
      expect(antesDoUpdate).toBe(["clientes|5|0|3|2", "empresas|2|0|2|0", "iss_municipios|3|0|2|1", "unidades|3|0|2|1"].join("\n"));
      expect(conferenciaB()).toBe(["clientes|5|3|0|2", "empresas|2|2|0|0", "iss_municipios|3|2|0|1", "unidades|3|2|0|1"].join("\n"));
    });

    it("conferência C: as cidades que não casam, para o dono corrigir", () => {
      expect(sql(consulta("SELECT tabela, cidade, estado", "ORDER BY cadastros DESC")))
        .toBe(["clientes|Cidade Que Não Existe|SP|1", "clientes|Goianía|SP|1", "unidades|Florínia|SP|1"].join("\n"));
    });

    it("grava o código onde a cidade + UF estão na lista (com ou sem acento, outra caixa, espaço sobrando, UF minúscula)", () => {
      expect(linhas("empresas", `"id", "codigo_ibge"`)).toBe("(e1,5208707);(e2,3549904);(e3,)");
      // c3: "Goianía" em SP não existe (Goiânia é GO); c4: cidade inventada; c5: vazia
      expect(linhas("clientes", `"id", "codigo_ibge"`)).toBe("(c1,3145455);(c2,5208707);(c3,);(c4,);(c5,);(c6,5300108)");
      // u3: "Florínia" é outra grafia (a oficial é Florínea): fica sem código, a tela mostra "fora da lista"
      expect(linhas("unidades", `"id", "codigo_ibge"`)).toBe("(u1,4209607);(u2,2605459);(u3,)");
      expect(linhas("iss_municipios", `"id", "codigo_ibge"`)).toBe("(r1,5208707);(r2,3549904);(r3,)");
    });

    it("não muda nome, UF nem nada além do código; rodar de novo não muda nada", () => {
      for (const t of ["empresas", "clientes", "unidades"]) expect(linhas(t, `"id", "cidade", "estado"`)).toBe(antesEndereco[t]);
      expect(linhas("iss_municipios", REGRA_SEM_CODIGO)).toBe(antesRegras);
      const depois = TABELAS_ANTES.map((t) => linhas(t)).join("\n");
      psql(["-f", PREENCHER]);
      expect(TABELAS_ANTES.map((t) => linhas(t)).join("\n")).toBe(depois);
    });

    it("não sobrescreve código já gravado (só preenche o vazio) e só faz UPDATE do código", () => {
      sql(`UPDATE "clientes" SET "codigo_ibge" = '9999999' WHERE "id" = 'c2'`);
      psql(["-f", PREENCHER]);
      expect(sql(`SELECT "codigo_ibge" FROM "clientes" WHERE "id" = 'c2'`)).toBe("9999999");
      const fonte = fs.readFileSync(PREENCHER, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
      expect(fonte).not.toMatch(/DELETE |DROP |TRUNCATE|ALTER |CREATE |INSERT /);
      expect(fonte.match(/UPDATE "/g)).toHaveLength(4);
      expect(fonte.match(/SET "codigo_ibge" = m\."codigo_ibge"/g)).toHaveLength(4);
      expect(fonte.match(/"codigo_ibge" IS NULL/g)).toHaveLength(4);
    });
  });
});
