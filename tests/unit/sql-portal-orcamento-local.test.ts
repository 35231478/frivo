/**
 * Acessos por local (#607, item f; PC2-17): o SQL de produção (prisma/sql/2027-06-14_portal_orcamento_local.sql) rodado
 * de verdade num PostgreSQL. Produção simulada = o schema de hoje SEM as duas colunas, com um cliente que já usa o
 * portal e um orçamento já aprovado. O arquivo roda DUAS vezes e:
 *  - cria `clientes.portal_local_aprova_orcamento` desligado (só o Administrador aprova pelo portal);
 *  - cria `orcamentos.aprovado_por_contato_id` vazio (o aprovado de antes fica como estava);
 *  - deixa o banco exatamente como o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/sql-portal-orcamento-local
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-14_portal_orcamento_local.sql");
const SCHEMA = `teste_portal_orc_local_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe.skipIf(!URL)("SQL de produção: aprovar orçamento do local e quem aprovou pelo portal — PostgreSQL real", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem as colunas
    sql(`ALTER TABLE clientes DROP COLUMN portal_local_aprova_orcamento; ALTER TABLE orcamentos DROP COLUMN aprovado_por_contato_id;`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO usuarios (id, empresa_id, nome, email, senha, atualizado_em) VALUES ('u1', 'e1', 'Marina', 'm@ficticio.test', 'x', now());
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, portal_ativo, atualizado_em) VALUES ('c1', 'e1', 'Colégio Fictício', '11.111.111/0001-11', true, now());
      INSERT INTO orcamentos (id, empresa_id, codigo, nome, cliente_id, criado_por_id, token_publico, status, assinado_por, atualizado_em)
        VALUES ('o1', 'e1', 'ORC-1', 'Orçamento 1', 'c1', 'u1', 'tok-o1', 'APROVADO', 'Carlos', now());
    `);
    rodar();
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("o cliente fica com o orçamento do local desligado e o portal como está", () => {
    expect(sql(`SELECT portal_local_aprova_orcamento || '|' || portal_ativo FROM clientes WHERE id = 'c1'`)).toBe("false|true");
  });

  it("o orçamento aprovado antes fica como estava, sem acesso anotado", () => {
    expect(sql(`SELECT status || '|' || assinado_por || '|' || coalesce(aprovado_por_contato_id, 'vazio') FROM orcamentos WHERE id = 'o1'`)).toBe("APROVADO|Carlos|vazio");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
