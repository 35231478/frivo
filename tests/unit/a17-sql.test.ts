/**
 * A17 (segunda rodada, item 1): o SQL de produção (prisma/sql/2027-04-20_materiais_a17.sql) rodado de verdade num
 * PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem o que o arquivo cria), com linhas:
 *  - só aditivo (leitura do arquivo);
 *  - idempotente (roda duas vezes; o que o sistema gravou entre uma rodada e outra não é desfeito);
 *  - as linhas que já existem ficam como estavam, com as colunas novas no padrão de fábrica;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/a17-sql
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-20_materiais_a17.sql");
const SCHEMA = `teste_sql_a17_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

const COLUNAS: [string, string][] = [
  // tipos_os.materiais_ao_concluir não está aqui: veio do SQL do app (2027-04-18), já aplicado em produção
  ["servico_materiais_equipamento", "por"], ["produtos", "fabricante"], ["produtos", "registro"],
  ["ordens_servico", "materiais_conferidos_em"], ["ordens_servico", "materiais_conferidos_por_id"],
  ["configuracoes", "conferir_materiais"], ["configuracoes", "materiais_tolerancia_pct"], ["configuracoes", "controlar_estoque_veiculo"],
];

describe("SQL de produção A17: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("cada coluna com ADD COLUMN IF NOT EXISTS, a tabela nova com CREATE TABLE IF NOT EXISTS, dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, DROP ou enum", () => {
    for (const [t, c] of COLUNAS) expect(corpo, `${t}.${c}`).toMatch(new RegExp(`ALTER TABLE "${t}" ADD COLUMN IF NOT EXISTS "${c}" `));
    expect(corpo).toMatch(/CREATE TABLE IF NOT EXISTS "estoque_transferencias"/);
    expect(corpo.match(/CREATE INDEX IF NOT EXISTS/g)).toHaveLength(2);
    expect(corpo).toMatch(/^\s*BEGIN;[\s\S]*COMMIT;\s*$/);
    expect(corpo.replace(/ON (UPDATE|DELETE) CASCADE/g, "")).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|CREATE TYPE|ALTER TYPE)\b/i);
    // NOT NULL só com padrão (as linhas que já existem ficam no padrão de fábrica)
    for (const l of corpo.split("\n").filter((x) => /ADD COLUMN/.test(x) && /NOT NULL/.test(x))) expect(l).toMatch(/NOT NULL DEFAULT/);
  });
  it("padrões de fábrica: conferência ligada, tolerância 50%, estoque do veículo desligado", () => {
    expect(corpo).toMatch(/"conferir_materiais" BOOLEAN NOT NULL DEFAULT true/);
    expect(corpo).toMatch(/"materiais_tolerancia_pct" INTEGER NOT NULL DEFAULT 50/);
    expect(corpo).toMatch(/"controlar_estoque_veiculo" BOOLEAN NOT NULL DEFAULT false/);
  });
});

describe.skipIf(!URL)("SQL de produção A17: materiais (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem o que este SQL cria
    sql(`DROP TABLE estoque_transferencias;`);
    for (const [t, c] of COLUNAS) sql(`ALTER TABLE ${t} DROP COLUMN ${c};`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id, portal_aceite_obrigatorio) VALUES ('cf1', 'e1', true);
      INSERT INTO tipos_os (id, empresa_id, nome, cor) VALUES ('t1', 'e1', 'Preventiva', '#123456');
      INSERT INTO produtos (id, empresa_id, nome) VALUES ('p1', 'e1', 'Bactericida (fictício)');
      INSERT INTO servicos (id, empresa_id, nome) VALUES ('s1', 'e1', 'Higienização');
      INSERT INTO servico_materiais_equipamento (id, empresa_id, servico_id, produto_id, quantidade, ordem) VALUES ('m1', 'e1', 's1', 'p1', 0.5, 0);
    `);
    rodar();
    // entre uma rodada e outra o sistema gravou: linha por OS, registro do produto, modo do tipo, configuração e um "Carregado"
    sql(`UPDATE servico_materiais_equipamento SET por = 'OS' WHERE id = 'm1';`);
    sql(`UPDATE produtos SET fabricante = 'Fabricante Teste', registro = '3.0000.0000.000-0' WHERE id = 'p1';`);
    sql(`UPDATE tipos_os SET materiais_ao_concluir = 'OBRIGATORIO' WHERE id = 't1';`);
    sql(`UPDATE configuracoes SET controlar_estoque_veiculo = true, materiais_tolerancia_pct = 30 WHERE id = 'cf1';`);
    sql(`INSERT INTO estoque_transferencias (id, empresa_id, produto_id, veiculo_id, quantidade) VALUES ('tr1', 'e1', 'p1', 'v1', 2);`);
    rodar();
    // As colunas que vieram depois na tabela recriada acima (Frente F: origem e observação da transferência)
    psql(["-f", path.join(RAIZ, "prisma/sql/2027-06-29_compras_estoque_frente_f.sql")]);
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("as linhas que já existiam ficam como estavam; rodar de novo não desfaz o que foi gravado", () => {
    expect(sql(`SELECT por || ' ' || quantidade FROM servico_materiais_equipamento WHERE id = 'm1'`)).toBe("OS 0.500");
    expect(sql(`SELECT fabricante || ' ' || registro FROM produtos WHERE id = 'p1'`)).toBe("Fabricante Teste 3.0000.0000.000-0");
    expect(sql(`SELECT materiais_ao_concluir FROM tipos_os WHERE id = 't1'`)).toBe("OBRIGATORIO");
    expect(sql(`SELECT portal_aceite_obrigatorio || ' ' || conferir_materiais || ' ' || materiais_tolerancia_pct || ' ' || controlar_estoque_veiculo FROM configuracoes WHERE id = 'cf1'`))
      .toBe("true true 30 true");
    expect(sql(`SELECT count(*) FROM estoque_transferencias`)).toBe("1");
  });

  it("apagar o produto apaga as transferências dele (CASCADE)", () => {
    sql(`DELETE FROM servico_materiais_equipamento WHERE produto_id = 'p1'; DELETE FROM produtos WHERE id = 'p1';`);
    expect(sql(`SELECT count(*) FROM estoque_transferencias`)).toBe("0");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    // O local da empresa na transferência do veículo veio depois (2027-07-10)
    psql(["-f", path.join(RAIZ, "prisma/sql/2027-07-10_estoque_unidades_locais.sql")]);
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
