/**
 * A9 (segunda rodada, item 3): o SQL de produção (prisma/sql/2027-04-22_equipes_a9.sql) rodado de verdade num
 * PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem o que o arquivo cria), com linhas:
 *  - só aditivo (leitura do arquivo);
 *  - idempotente (roda duas vezes; o que o sistema gravou entre uma rodada e outra não é desfeito);
 *  - as linhas que já existem ficam como estavam, com as colunas novas no padrão de fábrica;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/a9-sql
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-22_equipes_a9.sql");
const SCHEMA = `teste_sql_a9_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

const COLUNAS: [string, string][] = [
  ["atividades_os", "presentes_em"], ["atividades_os", "presentes_por_id"], ["configuracoes", "app_perguntar_presentes"],
];
const TABELAS = ["atividade_equipes", "atividade_presentes"];

describe("SQL de produção A9: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("cada coluna com ADD COLUMN IF NOT EXISTS, as tabelas novas com CREATE TABLE IF NOT EXISTS, dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, DROP ou enum", () => {
    for (const [t, c] of COLUNAS) expect(corpo, `${t}.${c}`).toMatch(new RegExp(`ALTER TABLE "${t}" ADD COLUMN IF NOT EXISTS "${c}" `));
    for (const t of TABELAS) expect(corpo, t).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS "${t}"`));
    expect(corpo.match(/CREATE INDEX IF NOT EXISTS/g)).toHaveLength(2);
    expect(corpo).toMatch(/^\s*BEGIN;[\s\S]*COMMIT;\s*$/);
    // o único DROP é a troca da regra da divisão pela ampliada, na mesma transação (nenhum dado muda)
    const TROCA = /ALTER TABLE "comissao_regras" DROP CONSTRAINT IF EXISTS "comissao_regras_divisao_check";/g;
    expect(corpo.match(TROCA)).toHaveLength(1);
    expect(corpo).toMatch(/CHECK \("divisao" IN \('IGUAL', 'POR_EXECUTOR', 'POR_CARGO', 'POR_HORAS'\)\)/);
    expect(corpo.replace(/ON (UPDATE|DELETE) CASCADE/g, "").replace(TROCA, "")).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|CREATE TYPE|ALTER TYPE)\b/i);
    for (const l of corpo.split("\n").filter((x) => /ADD COLUMN/.test(x) && /NOT NULL/.test(x))) expect(l).toMatch(/NOT NULL DEFAULT/);
  });
  it("padrão de fábrica: o app pergunta quem está junto", () => {
    expect(corpo).toMatch(/"app_perguntar_presentes" BOOLEAN NOT NULL DEFAULT true/);
  });
});

describe.skipIf(!URL)("SQL de produção A9: dupla e equipes (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem o que este SQL cria
    for (const t of TABELAS) sql(`DROP TABLE ${t};`);
    for (const [t, c] of COLUNAS) sql(`ALTER TABLE ${t} DROP COLUMN ${c};`);
    // a regra da divisão como está em produção (o SQL da comissão do executor)
    psql(["--single-transaction", "-f", path.join(RAIZ, "prisma/sql/2027-02-14_comissao_executor.sql")]);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id, app_o_que_levar) VALUES ('cf1', 'e1', false);
      INSERT INTO usuarios (id, empresa_id, nome, email, senha, atualizado_em) VALUES ('u1', 'e1', 'Escritório (fictício)', 'u@ficticio.test', 'x', now());
      INSERT INTO tecnicos (id, empresa_id, nome, cpf, telefone, atualizado_em) VALUES
        ('t1', 'e1', 'Técnico Um (fictício)', '000.000.001-91', '0', now()), ('t2', 'e1', 'Técnico Dois (fictício)', '000.000.002-72', '0', now());
      INSERT INTO equipes (id, empresa_id, nome, lider_id, atualizado_em) VALUES ('q1', 'e1', 'Equipe 1', 't1', now()), ('q2', 'e1', 'Equipe 2', 't2', now());
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, atualizado_em) VALUES ('c1', 'e1', 'Cliente (fictício)', '000', now());
      INSERT INTO ordens_servico (id, empresa_id, numero, cliente_id, criado_por_id, descricao, atualizado_em) VALUES ('os1', 'e1', 'OS-1', 'c1', 'u1', 'Preventiva', now());
      INSERT INTO atividades_os (id, empresa_id, ordem_servico_id, tecnico_id, equipe_id, titulo, atualizado_em) VALUES ('a1', 'e1', 'os1', 't1', 'q1', 'Preventiva', now());
      INSERT INTO atividade_tecnicos (atividade_id, tecnico_id) VALUES ('a1', 't2');
      INSERT INTO comissao_regras (id, empresa_id, quem_tipo, papel, sobre_tipo, base, valor, divisao, atualizado_em)
        VALUES ('r1', 'e1', 'TODOS', 'EXECUTOR', 'TODOS_SERVICOS', 'PERC_VENDA', 10, 'POR_CARGO', now());
    `);
    rodar();
    // entre uma rodada e outra o sistema gravou: as duas equipes, os presentes e a configuração desligada
    sql(`INSERT INTO atividade_equipes (atividade_id, equipe_id) VALUES ('a1', 'q1'), ('a1', 'q2');`);
    sql(`INSERT INTO atividade_presentes (atividade_id, tecnico_id) VALUES ('a1', 't1');`);
    sql(`UPDATE atividades_os SET presentes_em = now(), presentes_por_id = 'u1' WHERE id = 'a1';`);
    sql(`UPDATE configuracoes SET app_perguntar_presentes = false WHERE id = 'cf1';`);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("as linhas que já existiam ficam como estavam; rodar de novo não desfaz o que foi gravado", () => {
    expect(sql(`SELECT tecnico_id || ' ' || equipe_id || ' ' || (presentes_em IS NOT NULL) || ' ' || presentes_por_id FROM atividades_os WHERE id = 'a1'`)).toBe("t1 q1 true u1");
    expect(sql(`SELECT string_agg(tecnico_id, ',') FROM atividade_tecnicos WHERE atividade_id = 'a1'`)).toBe("t2");
    expect(sql(`SELECT app_o_que_levar || ' ' || app_perguntar_presentes FROM configuracoes WHERE id = 'cf1'`)).toBe("false false");
    expect(sql(`SELECT string_agg(equipe_id, ',' ORDER BY equipe_id) FROM atividade_equipes`)).toBe("q1,q2");
    expect(sql(`SELECT string_agg(tecnico_id, ',') FROM atividade_presentes`)).toBe("t1");
  });

  it("a regra da divisão aceita 'Pelas horas de cada um'; a regra que existia fica; valor fora da lista continua recusado", () => {
    expect(sql(`SELECT divisao FROM comissao_regras WHERE id = 'r1'`)).toBe("POR_CARGO");
    sql(`INSERT INTO comissao_regras (id, empresa_id, quem_tipo, papel, sobre_tipo, base, valor, divisao, atualizado_em)
      VALUES ('r2', 'e1', 'TODOS', 'EXECUTOR', 'TODOS_SERVICOS', 'PERC_VENDA', 10, 'POR_HORAS', now());`);
    expect(sql(`SELECT divisao FROM comissao_regras WHERE id = 'r2'`)).toBe("POR_HORAS");
    expect(() => sql(`UPDATE comissao_regras SET divisao = 'OUTRA' WHERE id = 'r2';`)).toThrow(/comissao_regras_divisao_check/);
    expect(sql(`SELECT count(*) FROM pg_constraint WHERE conname = 'comissao_regras_divisao_check' AND conrelid = 'comissao_regras'::regclass`)).toBe("1");
  });

  it("uma linha de configuração que nasce depois vem com a pergunta ligada", () => {
    sql(`INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e2', 'Outra (fictícia)', '11.222.333/0001-81', 'o@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id) VALUES ('cf2', 'e2');`);
    expect(sql(`SELECT app_perguntar_presentes FROM configuracoes WHERE id = 'cf2'`)).toBe("t");
  });

  it("apagar a equipe ou o técnico apaga as linhas dele (CASCADE); a atividade continua", () => {
    sql(`DELETE FROM atividade_tecnicos WHERE tecnico_id = 't2'; UPDATE equipes SET lider_id = NULL WHERE id = 'q2'; DELETE FROM equipes WHERE id = 'q2';`);
    expect(sql(`SELECT string_agg(equipe_id, ',') FROM atividade_equipes`)).toBe("q1");
    sql(`UPDATE atividades_os SET tecnico_id = NULL WHERE id = 'a1'; UPDATE equipes SET lider_id = NULL WHERE id = 'q1'; DELETE FROM tecnicos WHERE id = 't1';`);
    expect(sql(`SELECT count(*) FROM atividade_presentes`)).toBe("0");
    expect(sql(`SELECT count(*) FROM atividades_os`)).toBe("1");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
