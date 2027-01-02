/**
 * SEG-12, parte 2: o SQL de produção (prisma/sql/2027-06-19_link_publico_validade.sql) rodado de verdade num PostgreSQL.
 * Produção simulada = o schema de hoje SEM a coluna, com uma medição já enviada. O arquivo roda DUAS vezes e:
 *  - cria `medicoes.link_enviado_em` vazia (a medição já enviada continua valendo pelo `data_envio`);
 *  - não mexe em mais nada da medição;
 *  - deixa o banco exatamente como o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/frivo_qa" npx vitest run tests/unit/sql-link-publico-validade
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-19_link_publico_validade.sql");
const SCHEMA = `teste_sql_validade_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe.skipIf(!URL)("SQL de produção: validade do link público (SEG-12) — PostgreSQL real", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem a coluna
    sql(`ALTER TABLE medicoes DROP COLUMN link_enviado_em;`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, atualizado_em) VALUES ('c1', 'e1', 'Colégio Fictício', '11.111.111/0001-11', now());
      INSERT INTO medicoes (id, empresa_id, cliente_id, numero, token_publico, status, valor_total, valor_liquido, data_envio, atualizado_em)
        VALUES ('m1', 'e1', 'c1', 'MED-1', 'tok-m1', 'AGUARDANDO_APROVACAO', 100, 100, '2026-12-01 10:00:00', now());
    `);
    rodar();
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("a coluna nasce vazia e a medição já enviada fica como está", () => {
    expect(sql(`SELECT coalesce(link_enviado_em::text, 'vazio') || '|' || status || '|' || data_envio::text || '|' || token_publico FROM medicoes WHERE id = 'm1'`))
      .toBe("vazio|AGUARDANDO_APROVACAO|2026-12-01 10:00:00|tok-m1");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
