/**
 * Acessos por local (#607, PC2-16), PR 4: o SQL de produção (prisma/sql/2027-06-13_portal_pessoas.sql) rodado de
 * verdade num PostgreSQL. Produção simulada = o schema de hoje SEM as colunas, com um cliente que já usa o portal. O
 * arquivo roda DUAS vezes e:
 *  - cria `clientes.portal_autogestao` desligada (só a empresa convida e inativa, como hoje);
 *  - cria `contatos_cliente.convidado_por_contato_id` vazio (quem já tem acesso foi liberado pela empresa);
 *  - não mexe no portal nem nos acessos de quem já usa;
 *  - deixa o banco exatamente como o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-portal-pessoas
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-13_portal_pessoas.sql");
const SCHEMA = `teste_portal_pessoas_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe.skipIf(!URL)("SQL de produção: Pessoas no portal (autogestão e quem convidou) — PostgreSQL real", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem a coluna
    sql(`ALTER TABLE clientes DROP COLUMN portal_autogestao; ALTER TABLE contatos_cliente DROP COLUMN convidado_por_contato_id;`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, portal_ativo, atualizado_em) VALUES ('c1', 'e1', 'Colégio Fictício', '11.111.111/0001-11', true, now());
      INSERT INTO contatos_cliente (id, empresa_id, cliente_id, nome, email, senha, permissoes, atualizado_em) VALUES
        ('ctCarlos', 'e1', 'c1', 'Carlos', 'carlos@ficticio.test', '$2a$04$hash', '{"verOS": true}', now());
    `);
    rodar();
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("autogestão desligada e ninguém com convidador; o portal e o acesso de quem já usa ficam como estão", () => {
    expect(sql(`SELECT portal_autogestao || '|' || portal_ativo FROM clientes WHERE id = 'c1'`)).toBe("false|true");
    expect(sql(`SELECT coalesce(convidado_por_contato_id, 'vazio') || '|' || senha FROM contatos_cliente WHERE id = 'ctCarlos'`)).toBe("vazio|$2a$04$hash");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
