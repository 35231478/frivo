/**
 * Ficha da OS, parte 5 (etapa A conferir): o SQL de produção (prisma/sql/2027-05-10_os_conferencia_etapa.sql) rodado
 * de verdade num PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem as colunas novas):
 *  - só aditivo e idempotente (roda duas vezes; o que a empresa escolheu entre uma rodada e outra continua);
 *  - a empresa que já existe começa com TODAS, Faturar esperando e a hora do SQL em "desde"; as outras opções não mudam;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/sql-os-conferencia-etapa
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-05-10_os_conferencia_etapa.sql");
const SCHEMA = `teste_sql_conferencia_etapa_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);
const COLUNAS = [
  `ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "conferencia_quais" TEXT NOT NULL DEFAULT 'TODAS';`,
  `ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "faturar_espera_conferencia" BOOLEAN NOT NULL DEFAULT true;`,
  `ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "conferencia_desde" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;`,
];

describe("SQL de produção da etapa A conferir: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("três colunas novas (IF NOT EXISTS) em configuracoes, dentro de BEGIN/COMMIT; nenhum outro comando", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    for (const c of COLUNAS) expect(corpo).toContain(c);
    expect(corpo.match(/ADD COLUMN/g)).toHaveLength(3);
    expect([...new Set([...corpo.matchAll(/ALTER TABLE "([a-z_]+)"/g)].map((m) => m[1]))]).toEqual(["configuracoes"]);
    expect(corpo).not.toMatch(/\b(CREATE|UPDATE|DELETE|INSERT|DROP|TRUNCATE|ALTER COLUMN|RENAME)\b/i);
  });
  it("o schema do Prisma aponta para as mesmas colunas, com os mesmos padrões", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/conferenciaQuais\s+String\s+@default\("TODAS"\) @map\("conferencia_quais"\)/);
    expect(schema).toMatch(/faturarEsperaConferencia\s+Boolean\s+@default\(true\) @map\("faturar_espera_conferencia"\)/);
    expect(schema).toMatch(/conferenciaDesde\s+DateTime\s+@default\(now\(\)\) @map\("conferencia_desde"\)/);
  });
});

describe.skipIf(!URL)("SQL de produção da etapa A conferir (PostgreSQL real)", () => {
  let horaDoSql = "";
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem as colunas que este SQL cria
    sql(`ALTER TABLE configuracoes DROP COLUMN conferencia_quais, DROP COLUMN faturar_espera_conferencia, DROP COLUMN conferencia_desde;`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e2', 'Outra (fictícia)', '45.723.174/0002-00', 'e2@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id, conferir_materiais, materiais_tolerancia_pct) VALUES ('cfg1', 'e1', true, 30), ('cfg2', 'e2', false, 50);
    `);
    rodar();
    horaDoSql = sql(`SELECT conferencia_desde FROM configuracoes WHERE id = 'cfg1'`);
    // entre uma rodada e outra, a empresa e1 escolheu só as com destaque e faturar sem esperar
    sql(`UPDATE configuracoes SET conferencia_quais = 'DESTAQUE', faturar_espera_conferencia = false WHERE id = 'cfg1';`);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("as empresas que já existiam ganham TODAS, Faturar esperando e a hora do SQL; a chave e a tolerância não mudam", () => {
    expect(sql(`SELECT id || '=' || conferencia_quais || '/' || faturar_espera_conferencia || '/' || conferir_materiais || '/' || materiais_tolerancia_pct
      FROM configuracoes WHERE id = 'cfg2'`)).toBe("cfg2=TODAS/true/false/50");
    expect(horaDoSql).not.toBe("");
    expect(sql(`SELECT count(DISTINCT conferencia_desde) FROM configuracoes`)).toBe("1");
  });
  it("rodar de novo não desfaz a escolha da empresa nem regrava a hora", () => {
    rodar();
    expect(sql(`SELECT conferencia_quais || '/' || faturar_espera_conferencia || '/' || conferencia_desde FROM configuracoes WHERE id = 'cfg1'`))
      .toBe(`DESTAQUE/false/${horaDoSql}`);
  });
  it("empresa nova (linha criada depois) nasce com TODAS, esperando, e a hora em que foi criada", () => {
    sql(`INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e3', 'Nova (fictícia)', '45.723.174/0003-91', 'e3@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id) VALUES ('cfg3', 'e3');`);
    expect(sql(`SELECT conferencia_quais || '/' || faturar_espera_conferencia || '/' || (conferencia_desde IS NOT NULL) FROM configuracoes WHERE id = 'cfg3'`)).toBe("TODAS/true/true");
    sql(`DELETE FROM configuracoes WHERE id = 'cfg3'; DELETE FROM empresas WHERE id = 'e3';`);
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
