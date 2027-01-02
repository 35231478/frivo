/**
 * Acessos por local (#607, PC2-17), PR 1: o SQL de produção (prisma/sql/2027-06-11_portal_acessos_por_local.sql) rodado
 * de verdade num PostgreSQL. Produção simulada = o schema de hoje SEM a coluna e SEM a tabela, com um contato que já
 * tem acesso. O arquivo roda DUAS vezes e:
 *  - cria `contatos_cliente.papel_portal` vazio: quem já tem acesso continua sem papel (vê tudo, como hoje);
 *  - cria `contato_cliente_locais`, vazia, apagada junto com o contato ou o local;
 *  - um contato não repete o mesmo local;
 *  - deixa o banco exatamente como o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-portal-acessos-por-local
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-11_portal_acessos_por_local.sql");
const SCHEMA = `teste_portal_locais_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe.skipIf(!URL)("SQL de produção: acessos por local no portal — PostgreSQL real", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem a coluna e sem a tabela
    sql(`DROP TABLE contato_cliente_locais; ALTER TABLE contatos_cliente DROP COLUMN papel_portal;`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, portal_ativo, atualizado_em) VALUES ('c1', 'e1', 'Colégio Fictício', '11.111.111/0001-11', true, now());
      INSERT INTO unidades (id, empresa_id, cliente_id, nome, atualizado_em) VALUES ('uN', 'e1', 'c1', 'Unidade Norte', now()), ('uS', 'e1', 'c1', 'Unidade Sul', now());
      INSERT INTO contatos_cliente (id, empresa_id, cliente_id, nome, email, senha, permissoes, atualizado_em) VALUES
        ('ctCarlos', 'e1', 'c1', 'Carlos', 'carlos@ficticio.test', '$2a$04$hash', '{"verOS": true}', now());
    `);
    rodar();
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("quem já tem acesso fica sem papel (vê todos os locais, como hoje) e ninguém ganha local", () => {
    expect(sql(`SELECT coalesce(papel_portal, 'vazio') || '|' || senha || '|' || permissoes::text FROM contatos_cliente WHERE id = 'ctCarlos'`))
      .toBe('vazio|$2a$04$hash|{"verOS": true}');
    expect(sql(`SELECT count(*) FROM contato_cliente_locais`)).toBe("0");
  });

  it("os locais do Usuário de local: um local não se repete, e sai com o contato ou com o local", () => {
    sql(`UPDATE contatos_cliente SET papel_portal = 'LOCAL' WHERE id = 'ctCarlos'`);
    sql(`INSERT INTO contato_cliente_locais (id, empresa_id, contato_id, unidade_id, padrao) VALUES ('l1', 'e1', 'ctCarlos', 'uN', true), ('l2', 'e1', 'ctCarlos', 'uS', false)`);
    expect(() => sql(`INSERT INTO contato_cliente_locais (id, empresa_id, contato_id, unidade_id) VALUES ('l3', 'e1', 'ctCarlos', 'uN')`)).toThrow();
    sql(`DELETE FROM unidades WHERE id = 'uS'`);
    expect(sql(`SELECT string_agg(unidade_id, ',') FROM contato_cliente_locais`)).toBe("uN");
    sql(`DELETE FROM contatos_cliente WHERE id = 'ctCarlos'`);
    expect(sql(`SELECT count(*) FROM contato_cliente_locais`)).toBe("0");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
