/**
 * FOTOS DO VEÍCULO PELO APP ("Pedir fotos ao responsável"): o SQL de produção (prisma/sql/2027-04-30_veiculo_pedido_fotos.sql)
 * rodado de verdade num PostgreSQL descartável, a partir do banco como ele está HOJE (o Prisma atual sem a tabela nova),
 * com linhas:
 *  - idempotente (roda duas vezes; o pedido gravado entre uma rodada e outra não é desfeito);
 *  - o veículo, o colaborador e a empresa que já existem ficam exatamente como estavam (a tabela nasce vazia);
 *  - as chaves: apagar o veículo leva os pedidos dele; apagar o usuário que pediu só solta a referência;
 *  - o resultado é EXATAMENTE o que o Prisma espera (migrate diff vazio).
 *   PG_TESTE_URL="postgresql://postgres@localhost:5433/frivo" npx vitest run tests/unit/sql-app-fotos-veiculo
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { semTravar } from "./helpers/sem-travar";

const URL = process.env.PG_TESTE_URL;
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-04-30_veiculo_pedido_fotos.sql");
const SCHEMA = `teste_sql_fotos_veiculo_${process.pid}`;
const urlDo = (schema: string) => `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
const rodar = () => psql(["-f", ARQUIVO]);

describe("SQL de produção das fotos do veículo: só aditivo (leitura do arquivo)", () => {
  const corpo = readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  it("dentro de BEGIN/COMMIT; nenhum UPDATE, DELETE, DROP, TRUNCATE, INSERT, enum ou mudança de coluna existente", () => {
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    // o "ON DELETE/ON UPDATE" das chaves estrangeiras não conta
    expect(corpo.replace(/ON DELETE (CASCADE|SET NULL) ON UPDATE CASCADE/g, "")).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|INSERT|CREATE TYPE|ALTER TYPE|ALTER COLUMN|RENAME|ADD COLUMN)\b/i);
  });
  it("uma tabela nova, índices e chaves com IF NOT EXISTS; só a tabela nova é alterada", () => {
    expect(corpo.match(/CREATE TABLE IF NOT EXISTS "veiculo_pedidos_fotos"/g)).toHaveLength(1);
    expect(corpo.match(/CREATE TABLE/g)).toHaveLength(1);
    expect(corpo.match(/CREATE INDEX IF NOT EXISTS/g)).toHaveLength(2);
    expect(corpo.match(/CREATE INDEX/g)).toHaveLength(2);
    expect(corpo.match(/IF NOT EXISTS \(\s*SELECT 1 FROM pg_constraint/g)).toHaveLength(4);
    expect([...new Set([...corpo.matchAll(/ALTER TABLE "([a-z_]+)"/g)].map((m) => m[1]))]).toEqual(["veiculo_pedidos_fotos"]);
  });
  it("o schema do Prisma aponta para a mesma tabela, com as relações nomeadas", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    expect(schema).toMatch(/model VeiculoPedidoFotos \{[\s\S]*?@@index\(\[empresaId, tecnicoId\]\)[\s\S]*?@@index\(\[veiculoId\]\)[\s\S]*?@@map\("veiculo_pedidos_fotos"\)/);
    for (const r of ["VeiculoPedidoFotosEmpresa", "VeiculoPedidoFotosVeiculo", "VeiculoPedidoFotosTecnico", "VeiculoPedidoFotosPor"]) expect(schema.match(new RegExp(`"${r}"`, "g"))).toHaveLength(2);
  });
});

describe.skipIf(!URL)("SQL de produção das fotos do veículo (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`], { stdio: "pipe" });
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) }, stdio: "pipe",
    });
    // produção HOJE: sem o que este SQL cria
    sql(`DROP TABLE veiculo_pedidos_fotos;`);
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Refrigeração Teste (fictícia)', '45.723.174/0001-10', 'e@ficticio.test', now());
      INSERT INTO usuarios (id, empresa_id, nome, email, senha, atualizado_em) VALUES ('u1', 'e1', 'Gestora (fictícia)', 'g@ficticio.test', 'x', now());
      INSERT INTO tecnicos (id, empresa_id, nome, cpf, telefone, atualizado_em) VALUES ('t1', 'e1', 'Colaborador (fictício)', '1', '1', now());
      INSERT INTO veiculos (id, empresa_id, placa, modelo, fotos, fotos_rotulos, responsavel_id, atualizado_em)
        VALUES ('v1', 'e1', 'TST1A23', 'Utilitário', ARRAY['data:image/png;base64,AAA'], ARRAY['FRENTE'], 't1', now());
      INSERT INTO veiculos (id, empresa_id, placa, modelo, atualizado_em) VALUES ('v2', 'e1', 'TST9Z87', 'Furgão', now());
    `);
    rodar();
    // entre uma rodada e outra o escritório pediu fotos
    sql(`INSERT INTO veiculo_pedidos_fotos (id, empresa_id, veiculo_id, tecnico_id, pedido_por_id, atualizado_em) VALUES ('p1', 'e1', 'v1', 't1', 'u1', now());`);
    rodar();
  });
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("o que já existia fica como estava; o pedido gravado entre as rodadas continua, com os 4 ângulos de padrão", () => {
    expect(sql(`SELECT placa || ' ' || coalesce(cardinality(fotos), 0) || ' ' || coalesce(nullif(array_to_string(fotos_rotulos, ','), ''), '-') || ' ' || coalesce(responsavel_id, '-') FROM veiculos ORDER BY id`))
      .toBe("TST1A23 1 FRENTE t1\nTST9Z87 0 - -");
    expect(sql(`SELECT count(*) FROM veiculo_pedidos_fotos`)).toBe("1");
    expect(sql(`SELECT array_to_string(angulos, ',') || ' ' || coalesce(atendido_em::text, '-') || ' ' || coalesce(cancelado_em::text, '-') FROM veiculo_pedidos_fotos`))
      .toBe("FRENTE,TRASEIRA,LATERAL_ESQUERDA,LATERAL_DIREITA - -");
  });

  it("as chaves: o usuário que pediu apagado só solta a referência; o veículo apagado leva os pedidos", () => {
    sql(`DELETE FROM usuarios WHERE id = 'u1'`);
    expect(sql(`SELECT coalesce(pedido_por_id, '-') FROM veiculo_pedidos_fotos WHERE id = 'p1'`)).toBe("-");
    expect(() => sql(`INSERT INTO veiculo_pedidos_fotos (id, empresa_id, veiculo_id, tecnico_id, atualizado_em) VALUES ('p2', 'e1', 'nao-existe', 't1', now())`)).toThrow();
    sql(`DELETE FROM veiculos WHERE id = 'v1'`);
    expect(sql(`SELECT count(*) FROM veiculo_pedidos_fotos`)).toBe("0");
  });

  it("dá exatamente o que o Prisma espera: o migrate diff contra o schema.prisma fica vazio", async () => {
    const diff = await semTravar(path.join(RAIZ, "node_modules/.bin/prisma"), [
      "migrate", "diff", "--from-url", urlDo(SCHEMA), "--to-schema-datamodel", "prisma/schema.prisma", "--script",
    ], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: urlDo(SCHEMA) } });
    expect(diff.split("\n").filter((l) => l.trim() && !l.trim().startsWith("--"))).toEqual([]);
  });
});
