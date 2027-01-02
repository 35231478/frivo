/**
 * A34 (segunda rodada, item 2): o SQL de produção (prisma/sql/2027-04-21_ocorrencias_a34.sql) rodado de verdade num
 * PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem o que o arquivo cria), com linhas:
 *  - só aditivo (leitura do arquivo), com UMA exceção descrita: "pmoc_id" DROP NOT NULL (só relaxa a regra);
 *  - idempotente (roda duas vezes; o que o sistema gravou entre uma rodada e outra não é desfeito);
 *  - as linhas que já existem ficam como estavam (a não conformidade do PMOC continua com o plano e sem tipo), com as
 *    colunas novas no padrão de fábrica;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/a34-sql
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-21_ocorrencias_a34.sql");
const SCHEMA = `teste_sql_a34_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

const COLUNAS_OCORRENCIA = [
  "tipo", "cliente_id", "unidade_id", "etapa", "etapa_em", "dispensada_em", "dispensa_motivo", "dispensada_por_id", "confirmar_os_id",
  "confirmar_em", "reincidente_de_id", "indicada_por_tecnico_id", "chave_origem", "responsaveis", "escalonada_em", "lembrete_em",
];
const COLUNAS_CONFIG = [
  "ocorrencias_ligadas", "ocorrencias_ligadas_em", "ocorrencias_reincidencia_dias", "ocorrencias_lembrete_orcar_dias", "ocorrencias_lembrete_enviado_dias",
  "ocorrencias_lembrete_aprovado_dias", "ocorrencias_lembrete_recusado_dias", "ocorrencias_comissao_indicacao", "ocorrencias_portal_atencao",
  "ocorrencias_portal_reclamacao",
];

describe("SQL de produção A34: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("cada coluna com ADD COLUMN IF NOT EXISTS, as tabelas novas com CREATE TABLE IF NOT EXISTS, dentro de BEGIN/COMMIT", () => {
    for (const c of COLUNAS_OCORRENCIA) expect(corpo, c).toMatch(new RegExp(`ALTER TABLE "pmoc_ocorrencias" ADD COLUMN IF NOT EXISTS "${c}" `));
    for (const c of COLUNAS_CONFIG) expect(corpo, c).toMatch(new RegExp(`ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "${c}" `));
    expect(corpo).toMatch(/CREATE TABLE IF NOT EXISTS "ocorrencia_eventos"/);
    expect(corpo).toMatch(/CREATE TABLE IF NOT EXISTS "ocorrencia_regras"/);
    expect(corpo).toMatch(/^\s*BEGIN;[\s\S]*COMMIT;\s*$/);
  });
  it("nenhum UPDATE, DELETE, TRUNCATE ou enum; o único DROP é o DROP NOT NULL do pmoc_id (descrito no cabeçalho)", () => {
    const semCascata = corpo.replace(/ON (UPDATE|DELETE) (CASCADE|SET NULL)/g, "");
    expect(semCascata).not.toMatch(/\b(UPDATE|DELETE|TRUNCATE|CREATE TYPE|ALTER TYPE)\b/i);
    const drops = semCascata.split("\n").filter((l) => /\bDROP\b/i.test(l));
    expect(drops).toEqual(['ALTER TABLE "pmoc_ocorrencias" ALTER COLUMN "pmoc_id" DROP NOT NULL;']);
    // NOT NULL só com padrão (as linhas que já existem ficam no padrão de fábrica)
    for (const l of corpo.split("\n").filter((x) => /ADD COLUMN/.test(x) && /NOT NULL/.test(x))) expect(l).toMatch(/NOT NULL DEFAULT/);
  });
  it("padrões de fábrica: ligadas, reincidência 90, lembretes 2/7/3/30, comissão desligada, portal com atenção e reclamação", () => {
    expect(corpo).toMatch(/"ocorrencias_ligadas" BOOLEAN NOT NULL DEFAULT true/);
    expect(corpo).toMatch(/"ocorrencias_reincidencia_dias" INTEGER NOT NULL DEFAULT 90/);
    expect(corpo).toMatch(/"ocorrencias_lembrete_orcar_dias" INTEGER NOT NULL DEFAULT 2/);
    expect(corpo).toMatch(/"ocorrencias_lembrete_enviado_dias" INTEGER NOT NULL DEFAULT 7/);
    expect(corpo).toMatch(/"ocorrencias_lembrete_aprovado_dias" INTEGER NOT NULL DEFAULT 3/);
    expect(corpo).toMatch(/"ocorrencias_lembrete_recusado_dias" INTEGER NOT NULL DEFAULT 30/);
    expect(corpo).toMatch(/"ocorrencias_comissao_indicacao" BOOLEAN NOT NULL DEFAULT false/);
    expect(corpo).toMatch(/"ocorrencias_portal_atencao" BOOLEAN NOT NULL DEFAULT true/);
    expect(corpo).toMatch(/"ocorrencias_portal_reclamacao" BOOLEAN NOT NULL DEFAULT true/);
  });
});

describe.skipIf(!URL)("SQL de produção A34: ocorrências (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem o que este SQL cria, e o pmoc_id obrigatório
    sql(`DROP TABLE ocorrencia_eventos; DROP TABLE ocorrencia_regras;`);
    for (const c of COLUNAS_OCORRENCIA) sql(`ALTER TABLE pmoc_ocorrencias DROP COLUMN ${c};`);
    for (const c of COLUNAS_CONFIG) sql(`ALTER TABLE configuracoes DROP COLUMN ${c};`);
    sql(`ALTER TABLE pmoc_ocorrencias ALTER COLUMN pmoc_id SET NOT NULL;`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id, portal_aceite_obrigatorio) VALUES ('cf1', 'e1', true);
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, atualizado_em) VALUES ('c1', 'e1', 'Cliente Fictício', '11.222.333/0001-81', now());
      INSERT INTO unidades (id, empresa_id, cliente_id, nome, atualizado_em) VALUES ('u1', 'e1', 'c1', 'Matriz', now());
      INSERT INTO pmocs (id, empresa_id, cliente_id, unidade_id, nome, data_inicio, data_expiracao, atualizado_em)
        VALUES ('p1', 'e1', 'c1', 'u1', 'PMOC fictício', '2027-01-01', '2027-12-31', now());
      INSERT INTO pmoc_ocorrencias (id, empresa_id, pmoc_id, data, descricao, gravidade, atualizado_em)
        VALUES ('o1', 'e1', 'p1', '2027-03-01', 'Filtro saturado', 'MEDIA', now());
    `);
    rodar();
    // entre uma rodada e outra o sistema gravou: a configuração mudada, uma ocorrência fora do PMOC, o histórico e a regra
    sql(`UPDATE configuracoes SET ocorrencias_ligadas = false, ocorrencias_reincidencia_dias = 30, ocorrencias_portal_atencao = false WHERE id = 'cf1';`);
    sql(`INSERT INTO pmoc_ocorrencias (id, empresa_id, pmoc_id, tipo, cliente_id, data, descricao, gravidade, etapa, responsaveis, chave_origem, atualizado_em)
      VALUES ('o2', 'e1', NULL, 'PARADO', 'c1', '2027-04-21', 'Compressor parado', 'ALTA', 'A_ORCAR', ARRAY['us1'], 'situacao:a1:eq1', now());`);
    sql(`INSERT INTO ocorrencia_eventos (id, empresa_id, ocorrencia_id, tipo, texto) VALUES ('ev1', 'e1', 'o2', 'ABERTA', 'Aberta');`);
    sql(`INSERT INTO ocorrencia_regras (id, empresa_id, tipo, responsavel, papel, atualizado_em) VALUES ('r1', 'e1', 'RECLAMACAO', 'PAPEL', 'GESTOR', now());`);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("a não conformidade do PMOC que já existia continua igual: com o plano, sem tipo, sem etapa e sem responsáveis", () => {
    expect(sql(`SELECT pmoc_id || ' ' || descricao || ' ' || situacao FROM pmoc_ocorrencias WHERE id = 'o1'`)).toBe("p1 Filtro saturado ABERTA");
    expect(sql(`SELECT coalesce(tipo, '-') || ' ' || coalesce(etapa, '-') || ' ' || cardinality(responsaveis) FROM pmoc_ocorrencias WHERE id = 'o1'`)).toBe("- - 0");
  });

  it("a configuração que já existia fica no padrão de fábrica e o que foi gravado depois não é desfeito", () => {
    expect(sql(`SELECT portal_aceite_obrigatorio || ' ' || ocorrencias_ligadas || ' ' || ocorrencias_reincidencia_dias || ' ' || ocorrencias_portal_atencao || ' ' || ocorrencias_portal_reclamacao FROM configuracoes WHERE id = 'cf1'`))
      .toBe("true false 30 false true");
    expect(sql(`SELECT ocorrencias_lembrete_orcar_dias || '/' || ocorrencias_lembrete_enviado_dias || '/' || ocorrencias_lembrete_aprovado_dias || '/' || ocorrencias_lembrete_recusado_dias || ' ' || ocorrencias_comissao_indicacao FROM configuracoes WHERE id = 'cf1'`))
      .toBe("2/7/3/30 false");
  });

  it("a ocorrência fora do PMOC, o histórico e a regra gravados entre as rodadas ficam", () => {
    expect(sql(`SELECT tipo || ' ' || coalesce(pmoc_id, 'sem plano') || ' ' || etapa FROM pmoc_ocorrencias WHERE id = 'o2'`)).toBe("PARADO sem plano A_ORCAR");
    expect(sql(`SELECT count(*) FROM ocorrencia_eventos`)).toBe("1");
    expect(sql(`SELECT responsavel || ' ' || papel FROM ocorrencia_regras WHERE id = 'r1'`)).toBe("PAPEL GESTOR");
  });

  it("a chave de origem não repete (a abertura automática não duplica)", () => {
    expect(() => sql(`INSERT INTO pmoc_ocorrencias (id, empresa_id, tipo, data, descricao, gravidade, chave_origem, atualizado_em)
      VALUES ('o3', 'e1', 'PARADO', '2027-04-22', 'De novo', 'ALTA', 'situacao:a1:eq1', now());`)).toThrow();
  });

  it("apagar a ocorrência apaga o histórico dela (CASCADE)", () => {
    sql(`DELETE FROM pmoc_ocorrencias WHERE id = 'o2';`);
    expect(sql(`SELECT count(*) FROM ocorrencia_eventos`)).toBe("0");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
