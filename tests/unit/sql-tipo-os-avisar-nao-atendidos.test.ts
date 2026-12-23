/**
 * "Avisar equipamentos não atendidos" (decisão do Edione, 22/12 e 23/12): os DOIS arquivos de SQL rodados de verdade
 * num PostgreSQL. A coluna nasce vazia; o preenchimento marca só preventiva, PMOC e higienização, não troca a escolha
 * da empresa e roda 2 vezes sem mudar nada.
 *   PG_TESTE_URL=... npx vitest run tests/unit/sql-tipo-os-avisar-nao-atendidos
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const PASTA = path.resolve(__dirname, "../../prisma/sql");
const COLUNA = path.join(PASTA, "2027-07-03_tipo_os_avisar_nao_atendidos.sql");
const PREENCHER = path.join(PASTA, "2027-07-03_tipo_os_avisar_nao_atendidos_preencher.sql");
const SCHEMA = `teste_avisar_nao_atendidos_${process.pid}`;
const psql = (args: string[]) => execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
  env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
}).trim();
const quais = (valor: string) => psql(["-c", `SELECT string_agg("nome", ', ' ORDER BY "nome" COLLATE "C") FROM "tipos_os" WHERE "avisar_nao_atendidos" IS ${valor}`]);

it("os arquivos: a coluna é só aditiva; o preenchimento tem um UPDATE só nas linhas vazias", () => {
  const fonte = (a: string) => readFileSync(a, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  expect(fonte(COLUNA)).not.toMatch(/\b(UPDATE|DELETE|DROP|RENAME|INSERT)\b/i);
  expect(fonte(PREENCHER).match(/\bUPDATE\b/gi)).toHaveLength(1);
  expect(fonte(PREENCHER)).toMatch(/WHERE "avisar_nao_atendidos" IS NULL/);
  expect(fonte(PREENCHER)).not.toMatch(/\b(DELETE|DROP|ALTER|RENAME|INSERT)\b/i);
});

describe.skipIf(!URL)("SQL: avisar equipamentos não atendidos (PostgreSQL real)", () => {
  let depoisDaColuna = "";
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    psql(["-c", `CREATE TABLE "tipos_os" ("id" serial, "empresa_id" text, "nome" text NOT NULL, "modelo_relatorio" text);
      INSERT INTO "tipos_os" ("empresa_id", "nome", "modelo_relatorio") VALUES
        ('e1', 'Manutenção Preventiva', NULL), ('e1', 'PMOC', NULL), ('e1', 'HIGIENIZAÇÃO QUÍMICA', NULL), ('e1', 'Limpeza química', NULL),
        ('e1', 'Lavagem', 'HIGIENIZACAO'), ('e1', 'Manutenção corretiva', NULL), ('e1', 'Instalação', NULL), ('e1', 'Vistoria', 'VISTORIA'),
        ('e1', 'Visita técnica', NULL), ('e2', 'Conserto', NULL), ('e2', 'Preventiva mensal', NULL)`]);
    psql(["-f", COLUNA]); psql(["-f", COLUNA]);
    depoisDaColuna = quais("NULL");
    // a empresa e2 já escolheu "Não avisar" na preventiva dela: o preenchimento não troca
    psql(["-c", `UPDATE "tipos_os" SET "avisar_nao_atendidos" = false WHERE "nome" = 'Preventiva mensal'`]);
    psql(["-f", PREENCHER]); psql(["-f", PREENCHER]);
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("a coluna nasce vazia em todos os tipos", () => { expect(depoisDaColuna.split(", ")).toHaveLength(11); });
  it("só preventiva, PMOC e higienização avisam; conserto e os demais concluem direto; nenhum fica vazio", () => {
    expect(quais("true").split(", ").sort()).toEqual(["HIGIENIZAÇÃO QUÍMICA", "Lavagem", "Limpeza química", "Manutenção Preventiva", "PMOC"]);
    expect(quais("false").split(", ").sort()).toEqual(["Conserto", "Instalação", "Manutenção corretiva", "Preventiva mensal", "Vistoria", "Visita técnica"].sort());
    expect(quais("NULL")).toBe("");
  });
});
