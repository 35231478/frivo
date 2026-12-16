/**
 * Contas a pagar — conta de pagamento: o SQL de produção rodado de verdade num PostgreSQL, numa transação só (como o
 * `prisma db execute`), TRÊS vezes, num schema descartável com as tabelas como estão HOJE:
 *  - "conta_bancaria_id" nova e nula em contas_pagar, pagamentos_conta_pagar e contas_pagar_recorrencias, sem mexer em
 *    nenhum dado (o texto "banco" antigo continua);
 *  - FKs: conta bancária inexistente recusada; apagar a conta bancária só limpa o vínculo (a conta e o pagamento ficam);
 *  - as FKs nascem mesmo com um HOMÔNIMO em outro schema (a guarda olha a tabela, não só o nome);
 *  - 2ª e 3ª rodadas não mudam nada;
 *  - o arquivo OPCIONAL de preenchimento liga o pagamento pelo texto só quando UMA conta da MESMA empresa casa.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-contas-pagar-conta-bancaria
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const ARQUIVO = path.resolve(__dirname, "../../prisma/sql/2027-05-16_contas_pagar_conta_bancaria.sql");
const PREENCHER = path.resolve(__dirname, "../../prisma/sql/2027-05-16_contas_pagar_conta_bancaria_preencher.sql");
const SCHEMA = `teste_cp_conta_${process.pid}`;
const ISCA = `teste_cp_conta_isca_${process.pid}`;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` },
    encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const rodar = (arquivo = ARQUIVO) => psql(["--single-transaction", "-f", arquivo]);
const falha = (q: string) => { try { sql(q); return "gravou"; } catch (e) { return String((e as { stderr?: string }).stderr ?? e); } };
const coluna = (tabela: string, col: string) =>
  sql(`SELECT data_type || ':' || is_nullable || ':' || COALESCE(column_default, '-') FROM information_schema.columns WHERE table_schema = '${SCHEMA}' AND table_name = '${tabela}' AND column_name = '${col}'`);

const TABELAS = `
  CREATE TABLE "empresas" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL);
  CREATE TABLE "contas_bancarias" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "nome" TEXT NOT NULL, "banco" TEXT, "ativo" BOOLEAN NOT NULL DEFAULT true);
  CREATE TABLE "contas_pagar" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "numero" TEXT NOT NULL, "banco" TEXT, "status" TEXT NOT NULL);
  CREATE TABLE "pagamentos_conta_pagar" ("id" TEXT PRIMARY KEY, "conta_pagar_id" TEXT NOT NULL, "valor" DECIMAL(12,2) NOT NULL, "banco" TEXT);
  CREATE TABLE "contas_pagar_recorrencias" ("id" TEXT PRIMARY KEY, "empresa_id" TEXT NOT NULL, "descricao" TEXT NOT NULL);
`;

describe.skipIf(!URL)("SQL de produção: conta de pagamento nas contas a pagar (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${ISCA} CASCADE; CREATE SCHEMA ${ISCA};`]);
    // A isca: as mesmas constraints, com os mesmos nomes, em outro schema
    sql(`${TABELAS}
      ALTER TABLE "contas_pagar" ADD COLUMN "conta_bancaria_id" TEXT CONSTRAINT "contas_pagar_conta_bancaria_id_fkey" REFERENCES "contas_bancarias"("id");
      ALTER TABLE "pagamentos_conta_pagar" ADD COLUMN "conta_bancaria_id" TEXT CONSTRAINT "pagamentos_conta_pagar_conta_bancaria_id_fkey" REFERENCES "contas_bancarias"("id");
      ALTER TABLE "contas_pagar_recorrencias" ADD COLUMN "conta_bancaria_id" TEXT CONSTRAINT "contas_pagar_recorrencias_conta_bancaria_id_fkey" REFERENCES "contas_bancarias"("id");
    `, ISCA);
    sql(`${TABELAS}
      INSERT INTO "empresas" VALUES ('e1', 'Polar'), ('e2', 'Outra');
      INSERT INTO "contas_bancarias" VALUES ('cb1', 'e1', 'Inter PJ', 'Banco Inter', true), ('cb2', 'e1', 'Itaú', 'Itaú Unibanco', true),
        ('cb3', 'e1', 'Caixa da loja', NULL, true), ('cb4', 'e1', 'Caixa da Loja ', NULL, false), ('cb9', 'e2', 'Bradesco', 'Bradesco', true);
      INSERT INTO "contas_pagar" VALUES ('cp1', 'e1', 'CP-1', 'Banco do fornecedor', 'PAGO_TOTAL'), ('cp2', 'e1', 'CP-2', NULL, 'PENDENTE'), ('cp9', 'e2', 'CP-1', NULL, 'PAGO_TOTAL');
      INSERT INTO "pagamentos_conta_pagar" VALUES
        ('p1', 'cp1', 100, ' inter pj '), ('p2', 'cp1', 50, 'Itaú Unibanco'), ('p3', 'cp1', 10, 'caixa da loja'),
        ('p4', 'cp1', 5, 'Bradesco'), ('p5', 'cp1', 1, NULL), ('p6', 'cp1', 2, 'Nubank'), ('p9', 'cp9', 70, 'Bradesco');
      INSERT INTO "contas_pagar_recorrencias" VALUES ('r1', 'e1', 'Aluguel');
    `);
    rodar();
  });
  afterAll(() => { if (!process.env.MANTER) execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${ISCA} CASCADE;`]); });

  it("três colunas novas, nulas e sem padrão; nenhum dado existente muda", () => {
    for (const t of ["contas_pagar", "pagamentos_conta_pagar", "contas_pagar_recorrencias"]) expect(coluna(t, "conta_bancaria_id")).toBe("text:YES:-");
    expect(sql(`SELECT string_agg(numero || '|' || COALESCE(banco, '-') || '|' || status || '|' || COALESCE(conta_bancaria_id, 'null'), ',' ORDER BY id) FROM contas_pagar`))
      .toBe("CP-1|Banco do fornecedor|PAGO_TOTAL|null,CP-2|-|PENDENTE|null,CP-1|-|PAGO_TOTAL|null");
    expect(sql(`SELECT count(*) FILTER (WHERE conta_bancaria_id IS NULL) || '/' || count(*) FROM pagamentos_conta_pagar`)).toBe("7/7");
  });

  it("FKs: conta bancária inexistente recusada; apagada, o vínculo vira nulo e a conta e o pagamento ficam", () => {
    expect(falha(`UPDATE contas_pagar SET conta_bancaria_id = 'nao' WHERE id = 'cp2'`)).toContain("contas_pagar_conta_bancaria_id_fkey");
    expect(falha(`UPDATE pagamentos_conta_pagar SET conta_bancaria_id = 'nao' WHERE id = 'p5'`)).toContain("pagamentos_conta_pagar_conta_bancaria_id_fkey");
    expect(falha(`UPDATE contas_pagar_recorrencias SET conta_bancaria_id = 'nao' WHERE id = 'r1'`)).toContain("contas_pagar_recorrencias_conta_bancaria_id_fkey");
    sql(`INSERT INTO contas_bancarias VALUES ('tmp', 'e1', 'Temporária', NULL, true)`);
    sql(`UPDATE contas_pagar SET conta_bancaria_id = 'tmp' WHERE id = 'cp2'; UPDATE pagamentos_conta_pagar SET conta_bancaria_id = 'tmp' WHERE id = 'p5'; UPDATE contas_pagar_recorrencias SET conta_bancaria_id = 'tmp' WHERE id = 'r1';`);
    sql(`DELETE FROM contas_bancarias WHERE id = 'tmp'`);
    expect(sql(`SELECT (SELECT COALESCE(conta_bancaria_id, 'null') FROM contas_pagar WHERE id = 'cp2') || '|' || (SELECT COALESCE(conta_bancaria_id, 'null') FROM pagamentos_conta_pagar WHERE id = 'p5') || '|' || (SELECT COALESCE(conta_bancaria_id, 'null') FROM contas_pagar_recorrencias WHERE id = 'r1')`))
      .toBe("null|null|null");
  });

  it("2ª e 3ª rodadas não mudam nada (dados ficam; índices e FKs não duplicam, mesmo com a isca em outro schema)", () => {
    sql(`UPDATE contas_pagar SET conta_bancaria_id = 'cb1' WHERE id = 'cp2'`);
    rodar();
    rodar();
    expect(sql(`SELECT conta_bancaria_id FROM contas_pagar WHERE id = 'cp2'`)).toBe("cb1");
    expect(sql(`SELECT count(*) FROM pg_constraint WHERE connamespace = '${SCHEMA}'::regnamespace AND contype = 'f'`)).toBe("3");
    expect(sql(`SELECT string_agg(indexname, ',' ORDER BY indexname) FROM pg_indexes WHERE schemaname = '${SCHEMA}' AND indexname LIKE '%conta_bancaria_id_idx'`))
      .toBe("contas_pagar_conta_bancaria_id_idx,pagamentos_conta_pagar_conta_bancaria_id_idx");
    sql(`UPDATE contas_pagar SET conta_bancaria_id = NULL WHERE id = 'cp2'`);
  });

  it("preencher (opcional): liga só quando UMA conta da mesma empresa casa pelo nome ou pelo banco; roda de novo sem mudar nada", () => {
    rodar(PREENCHER);
    const ligados = () => sql(`SELECT string_agg(id || '=' || COALESCE(conta_bancaria_id, 'null'), ',' ORDER BY id) FROM pagamentos_conta_pagar`);
    // p1 pelo nome (maiúsculas e espaços), p2 pelo banco; p3: duas contas "caixa da loja" (uma inativa), fica sem;
    // p4: o Bradesco é de OUTRA empresa; p5 sem texto; p6 sem conta; p9 na própria empresa
    expect(ligados()).toBe("p1=cb1,p2=cb2,p3=null,p4=null,p5=null,p6=null,p9=cb9");
    expect(sql(`SELECT string_agg('[' || COALESCE(banco, '-') || ']', '' ORDER BY id) FROM pagamentos_conta_pagar`)).toBe("[ inter pj ][Itaú Unibanco][caixa da loja][Bradesco][-][Nubank][Bradesco]");
    expect(sql(`SELECT count(*) FROM contas_pagar WHERE conta_bancaria_id IS NOT NULL`)).toBe("0");
    rodar(PREENCHER);
    expect(ligados()).toBe("p1=cb1,p2=cb2,p3=null,p4=null,p5=null,p6=null,p9=cb9");
  });
});
