/**
 * P-08 (propostas do app, 08/12): o SQL de produção (prisma/sql/2027-05-08_app_anterior_outras_os.sql) rodado de verdade
 * num PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem a coluna nova), com linhas:
 *  - só aditivo e idempotente (roda duas vezes; o que a empresa desligou entre uma rodada e outra continua desligado);
 *  - a empresa que já existe começa com a opção LIGADA e as outras opções dela não mudam; a empresa nova nasce ligada;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/sql-app-anterior-outras-os
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-05-08_app_anterior_outras_os.sql");
const SCHEMA = `teste_sql_p08_anterior_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);
const opcoes = () => sql(`SELECT string_agg(id || '=' || app_anterior_outras_os || '/' || app_cadastrar_equipamento || '/' || app_desvincular_equipamento, ',' ORDER BY id) FROM configuracoes`);

describe("SQL de produção P-08: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("uma coluna nova (IF NOT EXISTS) em configuracoes, dentro de BEGIN/COMMIT; nenhum outro comando", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    expect(corpo).toContain(`ALTER TABLE "configuracoes" ADD COLUMN IF NOT EXISTS "app_anterior_outras_os" BOOLEAN NOT NULL DEFAULT true;`);
    expect(corpo.match(/ADD COLUMN/g)).toHaveLength(1);
    expect([...corpo.matchAll(/ALTER TABLE "([a-z_]+)"/g)].map((m) => m[1])).toEqual(["configuracoes"]);
    expect(corpo).not.toMatch(/\b(CREATE|UPDATE|DELETE|INSERT|DROP|TRUNCATE|ALTER COLUMN|RENAME)\b/i);
  });
  it("o schema do Prisma aponta para a mesma coluna, nascendo ligada", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/appAnteriorOutrasOs\s+Boolean @default\(true\) @map\("app_anterior_outras_os"\)/);
  });
});

describe.skipIf(!URL)("SQL de produção P-08: atendimento anterior de outras OS (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem a coluna que este SQL cria
    sql(`ALTER TABLE configuracoes DROP COLUMN app_anterior_outras_os;`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e2', 'Outra (fictícia)', '45.723.174/0002-00', 'e2@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id, app_cadastrar_equipamento, app_desvincular_equipamento) VALUES ('cfg1', 'e1', false, true), ('cfg2', 'e2', true, false);
    `);
    rodar();
    // entre uma rodada e outra, a empresa e1 desligou a opção
    sql(`UPDATE configuracoes SET app_anterior_outras_os = false WHERE id = 'cfg1';`);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("boolean NOT NULL com DEFAULT true; a empresa que já existia começa LIGADA e as outras opções dela não mudam", () => {
    expect(sql(`SELECT data_type || ' ' || is_nullable || ' ' || column_default FROM information_schema.columns
      WHERE table_schema = '${SCHEMA}' AND table_name = 'configuracoes' AND column_name = 'app_anterior_outras_os'`)).toBe("boolean NO true");
    expect(opcoes()).toBe("cfg1=false/false/true,cfg2=true/true/false");
  });
  it("rodar de novo não religa o que a empresa desligou", () => {
    rodar();
    expect(sql(`SELECT app_anterior_outras_os FROM configuracoes WHERE id = 'cfg1'`)).toBe("f");
  });
  it("empresa nova (linha criada depois) nasce ligada", () => {
    sql(`INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e3', 'Nova (fictícia)', '45.723.174/0003-91', 'e3@ficticio.test', now());
      INSERT INTO configuracoes (id, empresa_id) VALUES ('cfg3', 'e3');`);
    expect(sql(`SELECT app_anterior_outras_os FROM configuracoes WHERE id = 'cfg3'`)).toBe("t");
    sql(`DELETE FROM configuracoes WHERE id = 'cfg3'; DELETE FROM empresas WHERE id = 'e3';`);
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
