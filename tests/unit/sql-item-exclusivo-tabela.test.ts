/**
 * ANOTAÇÕES 03/12 — os dois SQL de "Disponível para", rodados de verdade num PostgreSQL (dados fictícios):
 *
 * 1. DEPLOY (prisma/sql/2027-04-06_item_exclusivo_tabela_preco.sql). Produção simulada = o schema de hoje SEM as colunas.
 *    Roda DUAS vezes e: cria as colunas (nulas em tudo), os índices e as chaves (apagar a tabela devolve o item ao geral);
 *    não muda nenhum dado existente (serviços e produtos iguais, byte a byte, fora a coluna nova nula); deixa o banco como o
 *    Prisma espera (migrate diff vazio); só ADD COLUMN/INDEX/CONSTRAINT.
 *
 * 2. OPCIONAL (docs/sql-opcional/tabela-preco-itens-exclusivos-termofrio.sql), só da empresa aprovada:
 *    as prévias vêm antes do BEGIN e só leem; a PRÉVIA 1 diz quantos itens cada tabela recebe e bate com o que o UPDATE
 *    marca; só marca tabela que existe (nome exato, uma só) e tem cliente — o grupo SSP sem tabela fica no geral; não
 *    sobrescreve o que alguém já escolheu; outra empresa com os mesmos nomes não é tocada; rodar de novo não muda nada;
 *    criada a tabela "Preços SSP" com cliente, rodar de novo marca só os SSP.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-item-exclusivo-tabela
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const DEPLOY = path.join(RAIZ, "prisma/sql/2027-04-06_item_exclusivo_tabela_preco.sql");
const OPCIONAL = path.join(RAIZ, "docs/sql-opcional/tabela-preco-itens-exclusivos-termofrio.sql");
const SCHEMA = `teste_sql_item_exclusivo_${process.pid}`;
const ALVO = "cmpod9ukd0000txjc8guqpuuf";
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;

function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const semComentarios = (texto: string) => texto.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
const foto = (tabela: string) => sql(`SELECT string_agg((to_jsonb(x) - 'tabela_exclusiva_id')::text, '|' ORDER BY id) FROM "${tabela}" x`);
/** Um comando do arquivo opcional, pelo rótulo do comentário que o antecede */
const comandoDe = (rotulo: string) => {
  const fonte = readFileSync(OPCIONAL, "utf8");
  const ini = fonte.indexOf(`-- ${rotulo}`);
  return semComentarios(fonte.slice(ini, fonte.indexOf(";", ini) + 1));
};
const previa1 = () => sql(comandoDe("PRÉVIA 1"));
const marcados = (empresa = ALVO) => sql(`
  SELECT string_agg(k || ':' || id || '=' || coalesce(tabela_exclusiva_id, '-'), ',' ORDER BY k, id) FROM (
    SELECT 's' AS k, id, tabela_exclusiva_id FROM servicos WHERE empresa_id = '${empresa}'
    UNION ALL SELECT 'p', id, tabela_exclusiva_id FROM produtos WHERE empresa_id = '${empresa}') x`);

describe.skipIf(!URL)("SQL de 'Disponível para' (deploy e opcional) — PostgreSQL real", () => {
  let antesServicos = "";
  let antesProdutos = "";
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // Produção HOJE: sem as colunas
    sql(`ALTER TABLE servicos DROP COLUMN tabela_exclusiva_id; ALTER TABLE produtos DROP COLUMN tabela_exclusiva_id;`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES
        ('${ALVO}', 'Empresa aprovada (fictícia)', '45.723.174/0001-10', 'a@ficticio.test', now()),
        ('e2', 'Outra (fictícia)', '11.222.333/0001-81', 'b@ficticio.test', now());
      INSERT INTO tabelas_preco (id, empresa_id, nome, tipo, atualizado_em) VALUES
        ('tSec', '${ALVO}', 'Preços SECULT', 'CONTRATO', now()),
        ('tHpm', '${ALVO}', 'Tabela de preços HPM', 'CONTRATO', now()),
        ('tSemCliente', '${ALVO}', 'Tabela vazia', 'PERSONALIZADA', now()),
        ('tSecE2', 'e2', 'Preços SECULT', 'CONTRATO', now());
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, tabela_preco_id, atualizado_em) VALUES
        ('cSec', '${ALVO}', 'Cliente SECULT (fictício)', '00000000000101', 'tSec', now()),
        ('cHpm', '${ALVO}', 'Cliente HPM (fictício)', '00000000000102', 'tHpm', now()),
        ('cSsp', '${ALVO}', 'Cliente SSP (fictício)', '00000000000103', NULL, now()),
        ('cE2', 'e2', 'Cliente da outra (fictício)', '00000000000104', 'tSecE2', now());
      INSERT INTO servicos (id, empresa_id, codigo, nome, valor_padrao) VALUES
        ('s1', '${ALVO}', 'PREV-12HW-SEC', 'Preventiva 12.000 split', 90),
        ('s2', '${ALVO}', 'LIMP-SECULT01', 'Limpeza SECULT', 80),
        ('s3', '${ALVO}', 'INST-9A24HW-HPM', 'Instalação 9 a 24 mil', 300),
        ('s4', '${ALVO}', 'TROC-COMPRESSOR-13A18-SSP', 'Troca de compressor', 900),
        ('s5', '${ALVO}', 'LIMP01', 'Limpeza de split', 150),
        ('s6', '${ALVO}', 'SECAGEM01', 'Secagem de serpentina', 120),
        ('s7', '${ALVO}', 'PREV-02-SEC', 'Preventiva já marcada à mão', 95),
        ('sE2', 'e2', 'PREV-12HW-SEC', 'Preventiva da outra', 90);
      INSERT INTO produtos (id, empresa_id, codigo, nome, descricao, codigo_origem) VALUES
        ('p1', '${ALVO}', 1, 'Capacitor de 35 mF SECULT', 'Cód. Field: SECULTPC044 · Peças internas', NULL),
        ('p2', '${ALVO}', 2, 'Hélice condensador - SSP', 'Cód. Field: PRD-DIV-119 · Peças de reposição', NULL),
        ('p3', '${ALVO}', 3, 'Mangueira para dreno', 'Cód. Field: PRD-DIV-090 · Peças de reposição', NULL),
        ('p4', '${ALVO}', 4, 'Filtro', NULL, 'SECULTPC058'),
        ('pE2', 'e2', 1, 'Capacitor SECULT', NULL, NULL);
    `);
    antesServicos = foto("servicos");
    antesProdutos = foto("produtos");
    psql(["-f", DEPLOY]);
    psql(["-f", DEPLOY]);
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  describe("deploy", () => {
    it("cria as colunas nulas em tudo; os dados existentes ficam iguais", () => {
      expect(sql(`SELECT count(*) FROM servicos WHERE tabela_exclusiva_id IS NOT NULL`)).toBe("0");
      expect(sql(`SELECT count(*) FROM produtos WHERE tabela_exclusiva_id IS NOT NULL`)).toBe("0");
      expect(foto("servicos")).toBe(antesServicos);
      expect(foto("produtos")).toBe(antesProdutos);
    });

    it("chaves estrangeiras: só tabela que existe; apagar a tabela devolve o item ao geral (SET NULL)", () => {
      expect(() => sql(`UPDATE servicos SET tabela_exclusiva_id = 'naoexiste' WHERE id = 's5'`)).toThrow();
      expect(sql(`SELECT string_agg(conrelid::regclass::text || ':' || confdeltype::text, ',' ORDER BY conname) FROM pg_constraint WHERE conname IN ('servicos_tabela_exclusiva_id_fkey', 'produtos_tabela_exclusiva_id_fkey') AND connamespace = '${SCHEMA}'::regnamespace`))
        .toBe("produtos:n,servicos:n");
    });

    it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
      const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
        "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
      ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
      expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
    });

    it("o arquivo só acrescenta: nada de apagar, atualizar ou inserir", () => {
      const comandos = semComentarios(readFileSync(DEPLOY, "utf8")).replace(/ON (DELETE|UPDATE) (CASCADE|SET NULL)/g, "");
      expect(comandos).not.toMatch(/\bDROP\b|\bDELETE\b|\bTRUNCATE\b|\bUPDATE\b|\bINSERT\b/i);
      expect(comandos).toMatch(/ADD COLUMN IF NOT EXISTS "tabela_exclusiva_id"/);
    });
  });

  describe("opcional (vínculo dos itens importados)", () => {
    it("as prévias vêm antes do BEGIN e só leem; todo comando tem o filtro da empresa; nada de INSERT/DELETE/DROP", () => {
      const texto = readFileSync(OPCIONAL, "utf8");
      expect(texto.indexOf("PRÉVIA 1")).toBeLessThan(texto.indexOf("BEGIN;"));
      expect(texto.indexOf("PRÉVIA 2")).toBeLessThan(texto.indexOf("BEGIN;"));
      expect(semComentarios(texto.slice(0, texto.indexOf("BEGIN;")))).not.toMatch(/\b(UPDATE|INSERT|DELETE)\b/);
      const fonte = semComentarios(texto);
      expect(fonte).not.toMatch(/\b(INSERT|DELETE|DROP|TRUNCATE|ALTER)\b/i);
      const comandos = fonte.split(";").map((c) => c.trim()).filter((c) => /^(SELECT|UPDATE)/.test(c));
      expect(comandos.length).toBe(4);
      for (const c of comandos) expect(c).toMatch(new RegExp(`"empresa_id" = '${ALVO}'`));
    });

    it("a PRÉVIA 1 diz quantos itens cada tabela recebe (SSP sem tabela: não marca)", () => {
      // grupo|tabela|tabelas_com_esse_nome|clientes_ligados|servicos|produtos|situacao
      expect(previa1().split("\n")).toEqual([
        "HPM|Tabela de preços HPM|1|1|1|0|vai marcar",
        "SECULT|Preços SECULT|1|1|3|2|vai marcar",
        "SSP|Preços SSP|0|0|1|1|NÃO marca (tabela ausente, repetida ou sem cliente)",
      ]);
    });

    it("marca só os grupos com tabela e cliente, bate com a prévia, não sobrescreve escolha manual e não toca a outra empresa", () => {
      sql(`UPDATE servicos SET tabela_exclusiva_id = 'tSemCliente' WHERE id = 's7'`); // escolhido à mão antes
      const outraAntes = marcados("e2");
      // a prévia (já com a escolha manual) conta 2 serviços SECULT (s1, s2), 2 produtos, 1 HPM
      expect(previa1().split("\n")[1]).toBe("SECULT|Preços SECULT|1|1|2|2|vai marcar");
      psql(["-f", OPCIONAL]);
      expect(marcados()).toBe([
        "p:p1=tSec", "p:p2=-", "p:p3=-", "p:p4=tSec",
        "s:s1=tSec", "s:s2=tSec", "s:s3=tHpm", "s:s4=-", "s:s5=-", "s:s6=-", "s:s7=tSemCliente",
      ].join(","));
      expect(marcados("e2")).toBe(outraAntes);
      // os dados do item (nome, código, preço, descrição) não mudam
      expect(sql(`SELECT nome || '|' || codigo || '|' || valor_padrao FROM servicos WHERE id = 's1'`)).toBe("Preventiva 12.000 split|PREV-12HW-SEC|90.00");
      expect(sql(`SELECT descricao FROM produtos WHERE id = 'p1'`)).toBe("Cód. Field: SECULTPC044 · Peças internas");
    });

    it("rodar de novo não muda nada e a prévia zera os grupos já marcados", () => {
      const antes = marcados();
      psql(["-f", OPCIONAL]);
      expect(marcados()).toBe(antes);
      expect(previa1().split("\n").slice(0, 2)).toEqual(["HPM|Tabela de preços HPM|1|1|0|0|vai marcar", "SECULT|Preços SECULT|1|1|0|0|vai marcar"]);
    });

    it("criada a tabela 'Preços SSP' e ligada ao cliente (pela tela), rodar de novo marca só os SSP", () => {
      sql(`INSERT INTO tabelas_preco (id, empresa_id, nome, tipo, atualizado_em) VALUES ('tSsp', '${ALVO}', 'Preços SSP', 'CONTRATO', now()); UPDATE clientes SET tabela_preco_id = 'tSsp' WHERE id = 'cSsp';`);
      expect(previa1().split("\n")[2]).toBe("SSP|Preços SSP|1|1|1|1|vai marcar");
      psql(["-f", OPCIONAL]);
      expect(marcados()).toBe([
        "p:p1=tSec", "p:p2=tSsp", "p:p3=-", "p:p4=tSec",
        "s:s1=tSec", "s:s2=tSec", "s:s3=tHpm", "s:s4=tSsp", "s:s5=-", "s:s6=-", "s:s7=tSemCliente",
      ].join(","));
    });
  });
});
