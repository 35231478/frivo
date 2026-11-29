/**
 * PJ4.2 (item 17) — o SQL de produção (prisma/sql/2027-03-03_pj42_materiais_campo_contrato.sql) rodado de verdade num
 * PostgreSQL descartável que nasce com o schema de ANTES (contrato e linha de medição COM dados): só acrescenta o tipo,
 * as colunas, o índice e a chave; é idempotente; não muda nenhuma linha (contrato existente fica sem opção = como antes);
 * e o resultado é EXATAMENTE o que o Prisma espera.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-pj42-material-campo
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-03_pj42_materiais_campo_contrato.sql");
const SCHEMA = `teste_pj42_${process.pid}`;
const PRISMA = `teste_pj42_prisma_${process.pid}`;
const TABELAS = ["contratos", "medicao_itens"];

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
// O padrão de coluna de tipo enum leva o schema ('ATIVO'::schema."StatusContrato"): fora da comparação
const colunas = (schema: string, t: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(replace(column_default, '${schema}.', ''), '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' ORDER BY column_name`);
const indices = (schema: string, t: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' ORDER BY indexname`);
const chaves = (schema: string, t: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass ORDER BY conname`);
const tipo = (schema: string) => sql(`SELECT string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder) FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
  JOIN pg_namespace n ON n.oid = t.typnamespace WHERE n.nspname = '${schema}' AND t.typname = 'MateriaisCampoContrato'`);
const push = (arquivo: string, schema: string) => {
  const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
  execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", arquivo], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
};
/** O schema.prisma de antes desta leva: o atual sem o tipo, as colunas, a ligação e o índice novos */
function schemaDeAntes(): string {
  const atual = fs.readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8")
    .replace(/\/\/\/ PJ4\.2 \(item 17\) — o material de campo das OS de um contrato\nenum MateriaisCampoContrato \{[\s\S]*?\n\}\n/, "");
  // Só as linhas desta leva: a coluna da linha de medição (`String? @map("os_item_id")`, a de os_materiais é obrigatória),
  // a relação dela, o índice dela e as duas colunas do contrato
  const linhas = atual.split("\n");
  const fimMedicaoItem = linhas.findIndex((l, i) => i > linhas.findIndex((x) => x.startsWith("model MedicaoItem {")) && l.startsWith("}"));
  const inicioMedicaoItem = linhas.findIndex((x) => x.startsWith("model MedicaoItem {"));
  const antes = linhas.filter((l, i) => {
    if (/materiaisCampo\s+MateriaisCampoContrato|materiaisCampoDesde\s+DateTime|MedicaoItemMaterialCampo/.test(l)) return false;
    if (i > inicioMedicaoItem && i < fimMedicaoItem && /osItemId|PJ4\.2 \(item 17\)/.test(l)) return false;
    return true;
  }).join("\n");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "schema-pj42-"));
  const p = path.join(dir, "schema.prisma");
  fs.writeFileSync(p, antes);
  return p;
}

const ANTES: Record<string, string> = {};

describe.skipIf(!URL)("SQL de produção: material de campo nas OS de contrato (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`]);
    push(schemaDeAntes(), SCHEMA);
    expect(colunas(SCHEMA, "contratos")).not.toMatch(/materiais_campo/);
    expect(tipo(SCHEMA)).toBe("");
    // Linhas que já existem (como na produção): um contrato e uma linha de medição
    sql(`SET session_replication_role = replica;
      INSERT INTO "contratos" ("id", "empresa_id", "cliente_id", "numero", "tipo", "data_inicio", "atualizado_em") VALUES ('ct1', 'e1', 'c1', 'CT-1', 'MANUTENCAO_PREVENTIVA', now(), now());
      INSERT INTO "medicao_itens" ("id", "medicao_id", "descricao", "valor_unitario", "valor_total") VALUES ('mi1', 'm1', 'Mensalidade', 100, 100);`);
    for (const t of TABELAS) ANTES[t] = sql(`SELECT row_to_json(x)::text FROM "${t}" x ORDER BY id`);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª vez: idempotente
    push("prisma/schema.prisma", PRISMA);
  }, 240_000);
  afterAll(() => { if (!process.env.MANTER_SCHEMA) execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`]); });

  it("o tipo e as duas tabelas ficam IDÊNTICOS aos do Prisma (colunas, tipos, padrões, índices e chaves)", () => {
    expect(tipo(SCHEMA)).toBe("JUNTO_FATURA,A_PARTE,INCLUSO");
    expect(tipo(SCHEMA)).toBe(tipo(PRISMA));
    for (const t of TABELAS) {
      expect(colunas(SCHEMA, t), t).toBe(colunas(PRISMA, t));
      expect(indices(SCHEMA, t), t).toBe(indices(PRISMA, t));
      expect(chaves(SCHEMA, t), t).toBe(chaves(PRISMA, t));
    }
  });

  it("nenhuma linha que já existia muda: o contrato fica sem opção (como antes) e a linha da medição sem material", () => {
    const c = JSON.parse(sql(`SELECT row_to_json(x)::text FROM "contratos" x ORDER BY id`));
    const { materiais_campo, materiais_campo_desde, ...restoC } = c;
    expect(restoC).toEqual(JSON.parse(ANTES.contratos));
    expect([materiais_campo, materiais_campo_desde]).toEqual([null, null]);
    const mi = JSON.parse(sql(`SELECT row_to_json(x)::text FROM "medicao_itens" x ORDER BY id`));
    const { os_item_id, ...restoM } = mi;
    expect(restoM).toEqual(JSON.parse(ANTES.medicao_itens));
    expect(os_item_id).toBeNull();
  });

  it("o arquivo só acrescenta: nada de DROP, DELETE, UPDATE, ALTER COLUMN, nem perfil de acesso", () => {
    // "ON DELETE SET NULL ON UPDATE CASCADE" é parte da chave estrangeira, não um comando
    const corpo = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").replace(/ON (DELETE|UPDATE) (SET NULL|CASCADE)/g, "");
    expect(corpo).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|RENAME|GRANT|REVOKE)\b/i);
    expect(corpo).not.toMatch(/ALTER COLUMN/i);
    for (const l of corpo.split("\n").filter((x) => /ADD COLUMN/.test(x))) expect(l).toMatch(/IF NOT EXISTS/);
  });
});
