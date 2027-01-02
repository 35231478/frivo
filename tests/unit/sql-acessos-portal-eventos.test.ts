/**
 * Histórico do acesso ao portal (#607, item e): o SQL de produção (prisma/sql/2027-07-15_acessos_portal_eventos.sql)
 * rodado de verdade num PostgreSQL. Produção simulada = o schema de hoje SEM a tabela, com um cliente que já usa o
 * portal. O arquivo roda DUAS vezes: a tabela nasce vazia, os acessos ficam como estão, apagar o cliente leva o
 * histórico dele e o banco fica exatamente como o Prisma espera (migrate diff vazio).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-15_acessos_portal_eventos.sql");
const SCHEMA = `teste_acesso_eventos_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe.skipIf(!URL)("SQL de produção: histórico do acesso ao portal — PostgreSQL real", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem a tabela
    sql(`DROP TABLE acessos_portal_eventos;`);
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

  it("a tabela nasce vazia e o acesso de quem já usa fica como está", () => {
    expect(sql(`SELECT count(*) FROM acessos_portal_eventos`)).toBe("0");
    expect(sql(`SELECT senha || '|' || (SELECT portal_ativo FROM clientes WHERE id = 'c1') FROM contatos_cliente WHERE id = 'ctCarlos'`)).toBe("$2a$04$hash|true");
  });

  it("o histórico sai com o cliente e fica quando o contato sai", () => {
    sql(`INSERT INTO clientes (id, empresa_id, nome, atualizado_em) VALUES ('c2', 'e1', 'Outro', now());
         INSERT INTO contatos_cliente (id, empresa_id, cliente_id, nome, atualizado_em) VALUES ('ctX', 'e1', 'c2', 'Rita', now());
         INSERT INTO acessos_portal_eventos (id, empresa_id, cliente_id, contato_id, contato_nome, acao) VALUES ('ev1', 'e1', 'c2', 'ctX', 'Rita', 'INATIVOU');
         DELETE FROM contatos_cliente WHERE id = 'ctX';`);
    expect(sql(`SELECT contato_nome FROM acessos_portal_eventos`)).toBe("Rita");
    sql(`DELETE FROM clientes WHERE id = 'c2'`);
    expect(sql(`SELECT count(*) FROM acessos_portal_eventos`)).toBe("0");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
