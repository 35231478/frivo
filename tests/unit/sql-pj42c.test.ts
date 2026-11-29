/**
 * PJ4.2 PR C — o SQL de produção (prisma/sql/2027-03-06_pj42c_escala_admissao_sem_email.sql) rodado de verdade num
 * PostgreSQL descartável, a partir do banco como está hoje (sem as três colunas), com um colaborador e uma admissão dentro:
 *  - idempotente (roda duas vezes);
 *  - as tabelas ficam EXATAMENTE como o Prisma espera: colunas, tipos, padrões, índices e chaves;
 *  - o colaborador e a admissão que já existiam ficam como estavam (as colunas novas nascem nulas);
 *  - nada de DROP/DELETE/UPDATE, nem mexer em coluna existente, nem em perfis de acesso ou configuração.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-pj42c
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-06_pj42c_escala_admissao_sem_email.sql");
const SCHEMA = `teste_sql_pj42c_${process.pid}`;
const PRISMA = `teste_sql_pj42c_prisma_${process.pid}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const colunas = (schema: string, t: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || is_nullable || ' ' || replace(coalesce(column_default, '-'), '${schema}.', '')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' ORDER BY column_name`);
const indices = (schema: string, t: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' ORDER BY indexname`);
const chaves = (schema: string, t: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass ORDER BY conname`);
const linha = (t: string, id: string) => sql(`SELECT row_to_json(x)::text FROM "${t}" x WHERE id = '${id}'`);
const push = (schema: string) => execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
  cwd: RAIZ, env: { ...process.env, DATABASE_URL: `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}` }, stdio: "pipe",
});

describe.skipIf(!URL)("SQL de produção: PJ4.2 PR C — escala e admissão sem e-mail (PostgreSQL real)", () => {
  let antesTecnico = "";
  let antesAdmissao = "";
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`]);
    push(PRISMA);
    // O banco de hoje: o Prisma sem as três colunas novas, com um colaborador e uma admissão dentro (dados fictícios)
    push(SCHEMA);
    sql(`ALTER TABLE "admissoes" DROP CONSTRAINT "admissoes_sem_email_confirmado_por_id_fkey";
      ALTER TABLE "admissoes" DROP COLUMN "sem_email_confirmado_em"; ALTER TABLE "admissoes" DROP COLUMN "sem_email_confirmado_por_id";
      ALTER TABLE "tecnicos" DROP COLUMN "jornada_escala";
      INSERT INTO "empresas" ("id", "nome", "cnpj", "email", "atualizado_em") VALUES ('e1', 'Empresa Exemplo', '12.345.678/0001-90', 'contato@exemplo.test', now());
      INSERT INTO "usuarios" ("id", "empresa_id", "nome", "email", "senha", "role", "atualizado_em") VALUES ('u1', 'e1', 'Ana Exemplo', 'ana@exemplo.test', 'x', 'ADMIN', now());
      INSERT INTO "tecnicos" ("id", "empresa_id", "nome", "cpf", "telefone", "jornada_dias", "jornada_entrada", "jornada_saida", "atualizado_em")
        VALUES ('t1', 'e1', 'Carlos Exemplo', '52998224725', '11988887777', '{SEG,TER}', '08:00', '17:00', now());
      INSERT INTO "admissoes" ("id", "empresa_id", "colaborador_id", "token", "situacao", "expira_em", "email_verificado", "atualizado_em")
        VALUES ('a1', 'e1', 't1', 'tok-exemplo', 'PREENCHENDO', now() + interval '7 days', 'carlos@exemplo.test', now());`);
    antesTecnico = linha("tecnicos", "t1");
    antesAdmissao = linha("admissoes", "a1");
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª vez: idempotente
  }, 240_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`]); });

  it("as tabelas ficam IDÊNTICAS às do Prisma: colunas, tipos, padrões, índices e chaves", () => {
    for (const t of ["tecnicos", "admissoes"]) {
      expect(colunas(SCHEMA, t)).toBe(colunas(PRISMA, t));
      expect(indices(SCHEMA, t)).toBe(indices(PRISMA, t));
      expect(chaves(SCHEMA, t)).toBe(chaves(PRISMA, t));
    }
  });

  it("o colaborador e a admissão de antes ficam como estavam; as colunas novas nascem nulas; a chave do RH vale", () => {
    const tec = JSON.parse(linha("tecnicos", "t1"));
    expect(tec.jornada_escala).toBeNull();
    delete tec.jornada_escala;
    expect(tec).toEqual(JSON.parse(antesTecnico));
    const adm = JSON.parse(linha("admissoes", "a1"));
    expect([adm.sem_email_confirmado_em, adm.sem_email_confirmado_por_id]).toEqual([null, null]);
    delete adm.sem_email_confirmado_em; delete adm.sem_email_confirmado_por_id;
    expect(adm).toEqual(JSON.parse(antesAdmissao));
    expect(() => sql(`UPDATE "admissoes" SET sem_email_confirmado_por_id = 'inexistente' WHERE id = 'a1'`)).toThrow();
  });

  it("o arquivo só acrescenta: nada de DROP, DELETE, UPDATE, ALTER COLUMN nem perfis ou configuração; a chave só se não existe", () => {
    const comandos = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    expect(comandos).not.toMatch(/^\s*(DROP|DELETE|UPDATE|TRUNCATE)\b/im);
    expect(comandos).not.toMatch(/\b(DROP (TABLE|COLUMN|INDEX)|DELETE FROM|UPDATE "|TRUNCATE|ALTER COLUMN)\b/i);
    expect(comandos).not.toMatch(/perfis_acesso|permissoes|configuracoes/i);
    expect(comandos.match(/ADD COLUMN IF NOT EXISTS/g)).toHaveLength(3);
    expect(comandos.match(/IF NOT EXISTS \(SELECT 1 FROM pg_constraint/g)).toHaveLength(1);
  });
});
