/** O SQL do encerramento da conta num PostgreSQL descartável: só aditivo, roda duas vezes e dá o que o Prisma espera */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-05_encerramento_conta.sql");
const SCHEMA = `teste_sql_encerramento_${process.pid}`;
const urlDo = `${URL}${URL?.includes("?") ? "&" : "?"}schema=${SCHEMA}`;
const psql = (args: string[]) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();
const sql = (q: string) => psql(["-c", q]);
const prisma = (args: string[]) => execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), args, { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo }, encoding: "utf8", stdio: "pipe" });

it("só cria: nada de apagar, renomear ou mudar tipo", () => {
  const texto = readFileSync(ARQUIVO, "utf8").replace(/--.*$/gm, "");
  expect(texto).not.toMatch(/\bDROP\b|\bTRUNCATE\b|\bRENAME\b|ALTER\s|DELETE\s+FROM|\bUPDATE\s+"/i);
});

describe.skipIf(!URL)("no PostgreSQL", () => {
  beforeAll(() => {
    prisma(["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"]);
    sql(`DROP TABLE empresa_encerramentos; DROP TABLE plataforma_config; INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Fictícia', '1', 'a@b.test', now())`);
    psql(["-f", ARQUIVO]);
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`], { stdio: "pipe" }); });

  it("roda de novo sem erro e sem desfazer o prazo mudado no painel", () => {
    expect(sql("SELECT id, prazo_encerramento_dias FROM plataforma_config")).toBe("frivo|90");
    sql("UPDATE plataforma_config SET prazo_encerramento_dias = 60");
    psql(["-f", ARQUIVO]);
    expect(sql("SELECT prazo_encerramento_dias FROM plataforma_config")).toBe("60");
  });

  it("um encerramento em andamento por empresa", () => {
    const novo = (id: string, situacao = "EM_ANDAMENTO") => sql(`INSERT INTO empresa_encerramentos (id, empresa_id, situacao, solicitado_por_nome, prazo_dias, reativar_ate) VALUES ('${id}', 'e1', '${situacao}', 'Ana', 90, '2027-03-22')`);
    novo("a", "CANCELADO"); novo("b"); novo("c", "CANCELADO");
    expect(() => novo("d")).toThrow(/um_em_andamento/);
  });

  it("igual ao schema do Prisma, fora o índice parcial, que ele não descreve", async () => {
    psql(["-f", path.join(RAIZ, "prisma/sql/2027-07-06_prazos_de_guarda.sql")]); // a coluna que veio depois na mesma tabela
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), ["migrate", "diff", "--from-url", urlDo, "--to-schema-datamodel", "prisma/schema.prisma", "--script"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo } });
    const comandos = diff.replace(/--.*$/gm, "").split(";").map((c) => c.trim()).filter(Boolean);
    expect(comandos.filter((c) => !c.includes("um_em_andamento"))).toEqual([]);
  });
});
