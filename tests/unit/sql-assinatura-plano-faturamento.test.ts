/**
 * Plano e faturamento em abas — o SQL de produção (prisma/sql/2027-07-05_assinatura_plano_e_faturamento.sql) rodado de verdade
 * num PostgreSQL descartável, a partir do banco sem as 5 colunas:
 *  - só aditivo (leitura do arquivo); idempotente (3 vezes, com linhas gravadas no meio, que não mudam);
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 * Pula a parte do banco sem PG_TESTE_URL.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-07-05_assinatura_plano_e_faturamento.sql");
const SCHEMA = `teste_sql_plano_faturamento_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL do Plano e faturamento: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("dentro de BEGIN/COMMIT; só ADD COLUMN IF NOT EXISTS, nenhuma obrigatória", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    expect(corpo).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|RENAME|INSERT|CREATE TYPE|ALTER COLUMN)\b/i);
    const alters = corpo.split("\n").filter((l) => /ALTER TABLE/.test(l));
    expect(alters).toHaveLength(5);
    for (const l of alters) expect(l).toMatch(/^ALTER TABLE "(cobrancas_frivo|assinaturas_frivo)" ADD COLUMN IF NOT EXISTS "[a-z_]+" (TEXT|INTEGER|VARCHAR\(\d+\));$/);
    // Do cartão, só cabem a bandeira e 4 dígitos
    expect(corpo).toContain('"cartao_final" VARCHAR(4)');
  });
});

describe.skipIf(!URL)("SQL do Plano e faturamento (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // antes: sem as 5 colunas
    sql(`ALTER TABLE "cobrancas_frivo" DROP COLUMN "plano_nome", DROP COLUMN "valor_cheio_centavos", DROP COLUMN "cartao_bandeira", DROP COLUMN "cartao_final"`);
    sql(`ALTER TABLE "assinaturas_frivo" DROP COLUMN "email_cobranca"`);
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("roda 3 vezes; a fatura que existe continua igual, com as colunas novas vazias", () => {
    rodar();
    sql(`INSERT INTO "empresas" ("id","nome","cnpj","email","atualizado_em") VALUES ('e1','X','1','x@x.exemplo',now())`);
    sql(`INSERT INTO "assinaturas_frivo" ("id","empresa_id","situacao","valor_centavos","atualizado_em") VALUES ('a1','e1','ATIVA',69700,now())`);
    sql(`INSERT INTO "cobrancas_frivo" ("id","assinatura_id","empresa_id","asaas_cobranca_id","valor_centavos","vencimento","situacao","atualizado_em") VALUES ('c1','a1','e1','p1',69700,'2027-07-01','PAGA',now())`);
    rodar();
    rodar();
    expect(sql(`SELECT situacao || ' ' || valor_centavos || ' ' || (num_nulls(plano_nome, valor_cheio_centavos, cartao_bandeira, cartao_final)) FROM "cobrancas_frivo"`)).toBe("PAGA 69700 4");
    expect(sql(`SELECT situacao || ' ' || (email_cobranca IS NULL) FROM "assinaturas_frivo"`)).toBe("ATIVA true");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
