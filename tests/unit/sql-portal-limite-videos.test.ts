/** O SQL do do limite de vídeos do portal num PostgreSQL descartável: só aditivo, roda duas vezes e dá o que o Prisma espera */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 120_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-07_portal_limite_videos.sql");
const SCHEMA = `teste_sql_videos_${process.pid}`;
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
    sql("DROP TABLE portal_video_envios; ALTER TABLE configuracoes DROP COLUMN portal_videos_por_chamado, DROP COLUMN portal_videos_por_dia; INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Fictícia', '1', 'a@b.test', now()); INSERT INTO configuracoes (id, empresa_id) VALUES ('c1', 'e1')");
    psql(["-f", ARQUIVO]);
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`], { stdio: "pipe" }); });

  it("a empresa que já existe recebe o padrão, e rodar de novo não desfaz o que ela mudou", () => {
    const ler = () => sql("SELECT portal_videos_por_chamado, portal_videos_por_dia FROM configuracoes");
    expect(ler()).toBe("5|10");
    sql("UPDATE configuracoes SET portal_videos_por_dia = 3");
    psql(["-f", ARQUIVO]);
    expect(ler()).toBe("5|3");
  });

  it("igual ao schema do Prisma", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), ["migrate", "diff", "--from-url", urlDo, "--to-schema-datamodel", "prisma/schema.prisma", "--script"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo } });
    const comandos = diff.replace(/--.*$/gm, "").split(";").map((c) => c.trim()).filter(Boolean);
    expect(comandos.filter((c) => !c.startsWith("DROP SCHEMA"))).toEqual([]);
  });
});
