/**
 * Acessos por local (#607, item h): o SQL de produção (prisma/sql/2027-06-15_os_solicitante_contato.sql) rodado de
 * verdade num PostgreSQL. Produção simulada = o schema de hoje SEM a coluna, com um chamado do QR já aberto. O arquivo
 * roda DUAS vezes e:
 *  - cria `ordens_servico.solicitante_contato` vazio (o chamado antigo fica como estava, com o contato na descrição);
 *  - deixa o banco exatamente como o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/sql-os-solicitante-contato
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-15_os_solicitante_contato.sql");
const SCHEMA = `teste_os_solic_contato_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe.skipIf(!URL)("SQL de produção: o contato de quem abriu pelo QR sem login — PostgreSQL real", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem a coluna
    sql(`ALTER TABLE ordens_servico DROP COLUMN solicitante_contato;`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO usuarios (id, empresa_id, nome, email, senha, atualizado_em) VALUES ('u1', 'e1', 'Marina', 'm@ficticio.test', 'x', now());
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, atualizado_em) VALUES ('c1', 'e1', 'Colégio Fictício', '11.111.111/0001-11', now());
      INSERT INTO ordens_servico (id, empresa_id, numero, cliente_id, criado_por_id, canal_abertura, solicitante_nome, descricao, atualizado_em)
        VALUES ('os1', 'e1', 'OS-1', 'c1', 'u1', 'QR_CODE', 'Visitante', 'Pingando. [Chamado via QR Code] Solicitante: Visitante · Telefone: 11977776666', now());
    `);
    rodar();
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("o chamado antigo fica como estava: contato vazio e a descrição intacta", () => {
    expect(sql(`SELECT coalesce(solicitante_contato, 'vazio') || '|' || solicitante_nome FROM ordens_servico WHERE id = 'os1'`)).toBe("vazio|Visitante");
    expect(sql(`SELECT descricao FROM ordens_servico WHERE id = 'os1'`)).toContain("Telefone: 11977776666");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
