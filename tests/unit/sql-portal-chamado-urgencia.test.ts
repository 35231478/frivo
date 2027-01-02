/**
 * PORTAL – RODADA 2 (B+C) — o SQL de produção (prisma/sql/2027-04-06_portal_chamado_urgencia.sql) rodado de verdade num
 * PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem o que este SQL cria), com linhas dentro:
 *  - idempotente (roda duas vezes; o que o sistema gravou entre uma rodada e outra não é desfeito);
 *  - os tipos de problema e as OS que já existem ficam como estão (sem sugestão, ordem 0, sem urgência do cliente);
 *  - a tabela de motivos nasce VAZIA (os padrões nascem pelo sistema) e o nome é único por empresa e nível;
 *  - apagar o tipo de OS / o tipo de problema só desliga a referência (SET NULL);
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-portal-chamado-urgencia
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-06_portal_chamado_urgencia.sql");
const SCHEMA = `teste_sql_r2bc_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe.skipIf(!URL)("SQL de produção: tipo do problema e urgência do chamado (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem o que este SQL cria (derrubar a coluna leva junto o índice e a FK dela)
    sql(`DROP TABLE motivos_urgencia;
      ALTER TABLE tipos_problema DROP COLUMN tipo_os_id, DROP COLUMN urgencia_sugerida, DROP COLUMN ordem;
      ALTER TABLE ordens_servico DROP COLUMN tipo_problema_id, DROP COLUMN urgencia_cliente, DROP COLUMN motivo_urgencia_cliente;`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO tipos_problema (id, empresa_id, nome) VALUES ('tp1', 'e1', 'Ar não gela'), ('tp2', 'e1', 'Vazamento'), ('tp3', 'e1', 'Outro');
      INSERT INTO usuarios (id, empresa_id, nome, email, senha, atualizado_em) VALUES ('u1', 'e1', 'Ana', 'a@ficticio.test', 'x', now());
      INSERT INTO clientes (id, empresa_id, nome, cpf_cnpj, atualizado_em) VALUES ('c1', 'e1', 'Cliente Fictício', '1', now());
      INSERT INTO ordens_servico (id, empresa_id, numero, cliente_id, criado_por_id, descricao, atualizado_em) VALUES ('os1', 'e1', 'OS-1', 'c1', 'u1', '[Ar não gela] sala 2', now());
    `);
    rodar();
    // entre uma rodada e outra o sistema gravou: sugestões num tipo, um motivo e um chamado com urgência
    sql(`INSERT INTO tipos_os (id, empresa_id, nome) VALUES ('to1', 'e1', 'Corretiva');
      UPDATE tipos_problema SET tipo_os_id = 'to1', urgencia_sugerida = 'URGENTE', ordem = 4 WHERE id = 'tp2';
      INSERT INTO motivos_urgencia (id, empresa_id, nome, nivel) VALUES ('m1', 'e1', 'Equipamento parado', 'URGENTE');
      INSERT INTO ordens_servico (id, empresa_id, numero, cliente_id, criado_por_id, descricao, atualizado_em, tipo_problema_id, urgencia_cliente, motivo_urgencia_cliente)
        VALUES ('os2', 'e1', 'OS-2', 'c1', 'u1', '[Vazamento] recepção', now(), 'tp2', 'URGENTE', 'Equipamento parado');`);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("o que já existia fica como estava: tipos sem sugestão e ordem 0; a OS antiga sem urgência do cliente", () => {
    expect(sql(`SELECT string_agg(id || ':' || coalesce(tipo_os_id, '-') || ':' || coalesce(urgencia_sugerida, '-') || ':' || ordem, ' ' ORDER BY id) FROM tipos_problema WHERE id IN ('tp1', 'tp3')`))
      .toBe("tp1:-:-:0 tp3:-:-:0");
    expect(sql(`SELECT coalesce(tipo_problema_id, '-') || ' ' || coalesce(urgencia_cliente, '-') || ' ' || coalesce(motivo_urgencia_cliente, '-') || ' ' || descricao FROM ordens_servico WHERE id = 'os1'`))
      .toBe("- - - [Ar não gela] sala 2");
  });
  it("rodar de novo não desfaz o que o sistema gravou no meio; os motivos não são semeados pelo script", () => {
    expect(sql(`SELECT tipo_os_id || ' ' || urgencia_sugerida || ' ' || ordem FROM tipos_problema WHERE id = 'tp2'`)).toBe("to1 URGENTE 4");
    expect(sql(`SELECT count(*) FROM motivos_urgencia`)).toBe("1");
    expect(sql(`SELECT tipo_problema_id || ' ' || urgencia_cliente || ' ' || motivo_urgencia_cliente FROM ordens_servico WHERE id = 'os2'`)).toBe("tp2 URGENTE Equipamento parado");
  });
  it("o motivo é único por empresa e nível; apagar o tipo de OS ou o tipo de problema só solta a referência", () => {
    expect(() => sql(`INSERT INTO motivos_urgencia (id, empresa_id, nome, nivel) VALUES ('m2', 'e1', 'Equipamento parado', 'URGENTE')`)).toThrow(/duplicate key|unique/i);
    sql(`INSERT INTO motivos_urgencia (id, empresa_id, nome, nivel) VALUES ('m3', 'e1', 'Equipamento parado', 'CRITICO')`);
    sql(`DELETE FROM tipos_os WHERE id = 'to1'`);
    expect(sql(`SELECT coalesce(tipo_os_id, 'NULO') FROM tipos_problema WHERE id = 'tp2'`)).toBe("NULO");
    sql(`DELETE FROM tipos_problema WHERE id = 'tp2'`);
    expect(sql(`SELECT coalesce(tipo_problema_id, 'NULO') || ' ' || urgencia_cliente FROM ordens_servico WHERE id = 'os2'`)).toBe("NULO URGENTE");
  });
  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
