/**
 * QA-24 / QA-31 — os SQL de produção rodados de verdade num PostgreSQL (schema descartável):
 *  - prisma/sql/2027-05-08_os_canal_abertura.sql: as duas colunas, aditivo, rodar duas vezes não muda nada;
 *  - prisma/sql/2027-05-08_os_canal_abertura_antigos.sql: a prévia só lê; a gravação (comentada no arquivo, rodada aqui
 *    descomentada) preenche só os chamados do cliente sem canal, a partir do registro de abertura do histórico.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/sql-os-canal-abertura
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const ADITIVO = path.resolve(__dirname, "../../prisma/sql/2027-05-08_os_canal_abertura.sql");
const ANTIGOS = path.resolve(__dirname, "../../prisma/sql/2027-05-08_os_canal_abertura_antigos.sql");
const SCHEMA = `teste_os_canal_${process.pid}`;

function psql(args: string[], entrada?: string) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` },
    encoding: "utf8", input: entrada, stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
/** A gravação do arquivo de antigos, como o Edione rodaria: as linhas entre "-- BEGIN;" e "-- COMMIT;" sem o "-- " */
function gravacaoDosAntigos(): string {
  const linhas = readFileSync(ANTIGOS, "utf8").split("\n");
  const ini = linhas.findIndex((l) => l.startsWith("-- BEGIN;"));
  const fim = linhas.findIndex((l) => l.startsWith("-- COMMIT;"));
  return linhas.slice(ini, fim + 1).map((l) => l.replace(/^-- ?/, "")).join("\n");
}
const estado = () => sql(`SELECT string_agg(id || ':' || coalesce(canal_abertura, '-') || ':' || coalesce(solicitante_nome, '-'), ',' ORDER BY id) FROM "ordens_servico"`);

describe.skipIf(!URL)("SQL de produção: canal de abertura da OS (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`]);
    sql(`
      CREATE TABLE "ordens_servico" ("id" TEXT PRIMARY KEY, "numero" TEXT, "chamado_numero" TEXT, "origem" TEXT NOT NULL, "criado_em" TIMESTAMP(3) DEFAULT now());
      CREATE TABLE "os_historico" ("id" TEXT PRIMARY KEY, "ordem_servico_id" TEXT NOT NULL, "acao" TEXT NOT NULL, "detalhes" TEXT, "criado_em" TIMESTAMP(3) NOT NULL);
      INSERT INTO "ordens_servico" ("id", "numero", "chamado_numero", "origem") VALUES
        ('a', 'OS-1', 'CHM-1', 'PORTAL_CLIENTE'), ('b', 'OS-2', 'CHM-2', 'PORTAL_CLIENTE'), ('c', 'OS-3', 'CHM-3', 'PORTAL_CLIENTE'),
        ('d', 'OS-4', NULL, 'MANUAL'), ('e', 'OS-5', 'CHM-5', 'PORTAL_CLIENTE');
      INSERT INTO "os_historico" VALUES
        ('h1', 'a', 'Chamado aberto via QR Code', 'CHM-1 — Ana Ribeiro', '2026-12-01 10:00'),
        ('h2', 'a', 'Status automático', 'ABERTA → AGENDADA', '2026-12-01 11:00'),
        ('h3', 'b', 'Chamado aberto pelo portal', 'CHM-2 — Júlia Prado', '2026-12-01 10:00'),
        ('h4', 'c', 'Orçamento solicitado via QR Code', 'CHM-3', '2026-12-01 10:00'),
        ('h5', 'd', 'Chamado aberto via QR Code', 'texto parecido numa OS da equipe', '2026-12-01 10:00');
    `);
  });
  afterAll(() => { if (URL) execFileSync("psql", [URL, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]); });

  it("aditivo: as duas colunas TEXT que aceitam vazio; rodar de novo não muda nada", () => {
    psql(["-f", ADITIVO]);
    psql(["-f", ADITIVO]);
    expect(sql(`SELECT string_agg(column_name || ':' || data_type || ':' || is_nullable, ',' ORDER BY column_name) FROM information_schema.columns
      WHERE table_schema = '${SCHEMA}' AND table_name = 'ordens_servico' AND column_name IN ('canal_abertura', 'solicitante_nome')`))
      .toBe("canal_abertura:text:YES,solicitante_nome:text:YES");
    expect(estado()).toBe("a:-:-,b:-:-,c:-:-,d:-:-,e:-:-");
  });

  it("antigos: a prévia só lê e mostra o que seria gravado", () => {
    const previa = psql(["-f", ANTIGOS]);
    expect(previa.split("\n")).toEqual([
      "a|OS-1|CHM-1|Chamado aberto via QR Code|QR_CODE|Ana Ribeiro",
      "b|OS-2|CHM-2|Chamado aberto pelo portal|PORTAL|Júlia Prado",
      "c|OS-3|CHM-3|Orçamento solicitado via QR Code|QR_CODE|",
    ]);
    expect(estado()).toBe("a:-:-,b:-:-,c:-:-,d:-:-,e:-:-");
  });

  it("antigos: a gravação preenche só chamados do cliente sem canal; rodar de novo não muda nada", () => {
    sql(`UPDATE "ordens_servico" SET canal_abertura = 'PORTAL', solicitante_nome = 'Já gravado' WHERE id = 'e'`);
    psql([], gravacaoDosAntigos());
    const depois = estado();
    expect(depois).toBe("a:QR_CODE:Ana Ribeiro,b:PORTAL:Júlia Prado,c:QR_CODE:-,d:-:-,e:PORTAL:Já gravado");
    psql([], gravacaoDosAntigos());
    expect(estado()).toBe(depois);
    expect(psql(["-f", ANTIGOS])).toBe(""); // a prévia volta vazia
  });
});
