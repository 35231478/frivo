/** O SQL do dos prazos de guarda num PostgreSQL descartável: só aditivo, roda duas vezes e dá o que o Prisma espera */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-06_prazos_de_guarda.sql");
const SCHEMA = `teste_sql_guarda_${process.pid}`;
const urlDo = `${URL}${URL?.includes("?") ? "&" : "?"}schema=${SCHEMA}`;
const psql = (args: string[]) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();
const sql = (q: string) => psql(["-c", q]);
const prisma = (args: string[]) => execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), args, { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo }, encoding: "utf8", stdio: "pipe" });

it("só cria: nada de apagar, renomear ou mudar tipo", () => {
  const texto = readFileSync(ARQUIVO, "utf8").replace(/--.*$/gm, "");
  expect(texto).not.toMatch(/\bDROP\b|\bTRUNCATE\b|\bRENAME\b|ALTER\s+COLUMN|DELETE\s+FROM|\bUPDATE\s+"/i);
});

describe.skipIf(!URL)("no PostgreSQL", () => {
  beforeAll(() => {
    prisma(["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"]);
    sql("INSERT INTO plataforma_config (id, prazo_encerramento_dias) VALUES ('frivo', 45); ALTER TABLE plataforma_config DROP COLUMN prazos_guarda");
    psql(["-f", ARQUIVO]);
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`], { stdio: "pipe" }); });

  it("cria com padrão vazio, e rodar de novo não desfaz o prazo salvo", () => {
    expect(sql("SELECT prazo_encerramento_dias, prazos_guarda FROM plataforma_config")).toBe("45|{}");
    sql(`UPDATE plataforma_config SET prazos_guarda = '{"OS": 24}'`);
    psql(["-f", ARQUIVO]);
    expect(sql("SELECT prazos_guarda->>'OS' FROM plataforma_config")).toBe("24");
  });

  it("igual ao schema do Prisma", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), ["migrate", "diff", "--from-url", urlDo, "--to-schema-datamodel", "prisma/schema.prisma", "--script"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo } });
    const comandos = diff.replace(/--.*$/gm, "").split(";").map((c) => c.trim()).filter(Boolean);
    expect(comandos.filter((c) => !c.startsWith("DROP SCHEMA"))).toEqual([]);
  });
});
