/**
 * R4 (teste de campo 05/12): o SQL de produção (prisma/sql/2027-04-16_relatorio_conteudo.sql) rodado de verdade num
 * PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem as colunas novas), com linhas dentro:
 *  - só aditivo (leitura do arquivo);
 *  - idempotente (roda duas vezes; o que o sistema gravou entre uma rodada e outra não é desfeito);
 *  - as linhas que já existem ficam como estavam, com as colunas novas vazias;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/r4-sql
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-16_relatorio_conteudo.sql");
const SCHEMA = `teste_sql_r4_conteudo_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

const COLUNAS: [string, string][] = [
  ["atividades_os", "acompanhante_nome"], ["atividades_os", "acompanhante_funcao"], ["atividades_os", "relatorio_conclusao"],
  ["atividades_os", "relatorio_proximo_passo"], ["atividades_os", "higienizacao_produto"], ["atividades_os", "higienizacao_fabricante"],
  ["atividades_os", "higienizacao_registro"], ["atividades_os", "higienizacao_metodo"],
  ["atividades_os", "relatorio_texto"], ["atividades_os", "relatorio_texto_por"], ["atividades_os", "relatorio_texto_em"],
  ["atividade_equipamentos", "situacao"], ["atividade_equipamentos", "necessidade"],
  ["tipos_os", "modelo_relatorio"], ["configuracoes", "relatorio_higienizacao"],
  // o ícone do tipo de equipamento (vazio = automático pelo tipo base)
  ["tipos_equipamento_custom", "icone"],
];

describe("SQL de produção R4: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("cada coluna nova com ADD COLUMN IF NOT EXISTS, dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, DROP ou enum", () => {
    for (const [t, c] of COLUNAS) expect(corpo, `${t}.${c}`).toMatch(new RegExp(`ALTER TABLE "${t}" ADD COLUMN IF NOT EXISTS "${c}" (TEXT|JSONB|TIMESTAMP\\(3\\));`));
    expect(corpo.match(/ALTER TABLE/g)).toHaveLength(COLUNAS.length);
    expect(corpo).toMatch(/^\s*BEGIN;[\s\S]*COMMIT;\s*$/);
    expect(corpo).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|CREATE TYPE|ALTER TYPE|NOT NULL)\b/i);
  });
});

describe.skipIf(!URL)("SQL de produção R4: conteúdo do relatório (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem as colunas que este SQL cria
    for (const [t, c] of COLUNAS) sql(`ALTER TABLE ${t} DROP COLUMN ${c};`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id, portal_aceite_obrigatorio) VALUES ('cf1', 'e1', true);
      INSERT INTO tipos_os (id, empresa_id, nome, cor) VALUES ('t1', 'e1', 'Vistoria técnica', '#123456');
      INSERT INTO tipos_equipamento_custom (id, empresa_id, nome, chave_enum) VALUES ('te1', 'e1', 'Split Hi-Wall (parede)', 'AR_CONDICIONADO_SPLIT'), ('te2', 'e1', 'Chiller', 'CHILLER');
    `);
    rodar();
    // entre uma rodada e outra o sistema gravou o modelo do tipo e o padrão da higienização
    sql(`UPDATE tipos_os SET modelo_relatorio = 'VISTORIA' WHERE id = 't1';`);
    sql(`UPDATE configuracoes SET relatorio_higienizacao = '{"produto":"Bactericida X"}' WHERE id = 'cf1';`);
    sql(`UPDATE tipos_equipamento_custom SET icone = 'cassete' WHERE id = 'te1';`);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("as linhas que já existiam ficam como estavam; rodar de novo não desfaz o que foi gravado", () => {
    expect(sql(`SELECT nome || ' ' || cor || ' ' || modelo_relatorio FROM tipos_os WHERE id = 't1'`)).toBe("Vistoria técnica #123456 VISTORIA");
    expect(sql(`SELECT portal_aceite_obrigatorio || ' ' || (relatorio_higienizacao->>'produto') FROM configuracoes WHERE id = 'cf1'`)).toBe("true Bactericida X");
    // tipo de equipamento: o ícone escolhido fica; o outro tipo segue vazio (automático); nome e âncora não mudam
    expect(sql(`SELECT id || ' ' || nome || ' ' || chave_enum || ' ' || COALESCE(icone, '(vazio)') FROM tipos_equipamento_custom ORDER BY id`).split("\n"))
      .toEqual(["te1 Split Hi-Wall (parede) AR_CONDICIONADO_SPLIT cassete", "te2 Chiller CHILLER (vazio)"]);
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
