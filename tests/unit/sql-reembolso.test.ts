/**
 * REEMBOLSO PRONTO PARA PAGAR — o SQL de produção (prisma/sql/2027-03-05_reembolso_pronto_para_pagar.sql) rodado de
 * verdade num PostgreSQL descartável que nasce com o schema de ANTES e COM dados: só acrescenta colunas, a tabela da
 * trilha, os índices e as chaves; é idempotente; não muda nenhuma linha (as novas colunas nascem vazias ou no padrão
 * "nada muda"); e o resultado é EXATAMENTE o que o Prisma espera.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sql-reembolso
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-03-05_reembolso_pronto_para_pagar.sql");
const SCHEMA = `teste_reemb_${process.pid}`;
const PRISMA = `teste_reemb_prisma_${process.pid}`;
const TABELAS = ["configuracoes", "clientes", "contratos", "tecnicos", "despesas_campo", "contas_pagar", "colaborador_pagamento_eventos"];
/** As tabelas com linhas de antes e as colunas que esta leva acrescenta em cada uma (com o valor esperado delas) */
const NOVAS: Record<string, Record<string, unknown>> = {
  configuracoes: { reembolso_config: null },
  clientes: { reembolsa_despesas: false },
  contratos: { reembolsa_despesas: false },
  tecnicos: { pix_tipo: null, titular_nome: null, titular_documento: null },
  despesas_campo: { reembolso_conta_id: null, lancada_em: null, posicao_lat: null, posicao_lng: null, posicao_em: null, antecipada_em: null, antecipada_por_id: null, antecipacao_motivo: null },
  contas_pagar: { reembolso_tipo: null, pagamento_destino: null, dados_pagamento_pendentes: false, pagamento_externo_id: null },
};

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-c", q]);
// O padrão de coluna de tipo enum leva o schema ('X'::schema."Tipo"): fora da comparação
const colunas = (schema: string, t: string) => sql(`SELECT column_name || ' ' || data_type || ' ' || udt_name || ' ' || is_nullable || ' ' || coalesce(replace(column_default, '${schema}.', ''), '-')
  FROM information_schema.columns WHERE table_schema = '${schema}' AND table_name = '${t}' ORDER BY column_name`);
const indices = (schema: string, t: string) => sql(`SELECT replace(indexdef, '${schema}.', '') FROM pg_indexes WHERE schemaname = '${schema}' AND tablename = '${t}' ORDER BY indexname`);
const chaves = (schema: string, t: string) => sql(`SELECT conname || ' ' || replace(pg_get_constraintdef(c.oid), '${schema}.', '') FROM pg_constraint c
  JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = '${schema}' AND conrelid = '${schema}.${t}'::regclass ORDER BY conname`);
const linhas = (t: string) => sql(`SELECT coalesce(json_agg(row_to_json(x) ORDER BY x.id)::text, '[]') FROM "${t}" x`);
const push = (arquivo: string, schema: string) => {
  const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${schema}`;
  execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", arquivo], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
};

/** O schema.prisma de antes desta leva: o atual sem a tabela da trilha e sem os campos novos */
function schemaDeAntes(): string {
  const atual = fs.readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8")
    .replace(/\nmodel ColaboradorPagamentoEvento \{[\s\S]*?\n\}\n/, "\n");
  const GERAL = /^\s+(reembolsoConfig|pixTipo|titularNome|titularDocumento|pagamentoEventos|reembolsaDespesas|reembolsoTipo|pagamentoDestino|dadosPagamentoPendentes|pagamentoExternoId|despesasReembolso)\s/;
  // Dentro de DespesaCampo (lancadaEm também existe em outro modelo, de antes)
  const DA_DESPESA = /^\s+(reembolsoContaId|lancadaEm|posicaoLat|posicaoLng|posicaoEm|antecipadaEm|antecipadaPorId|antecipacaoMotivo|reembolsoConta)\s|@@index\(\[reembolsoContaId\]\)/;
  let naDespesa = false;
  const antes = atual.split("\n").filter((l) => {
    if (l.startsWith("model DespesaCampo {")) naDespesa = true;
    else if (naDespesa && l.startsWith("}")) naDespesa = false;
    if (GERAL.test(l)) return false;
    if (naDespesa && DA_DESPESA.test(l)) return false;
    return true;
  }).join("\n");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "schema-reemb-"));
  const p = path.join(dir, "schema.prisma");
  fs.writeFileSync(p, antes);
  return p;
}

const ANTES: Record<string, string> = {};

describe.skipIf(!URL)("SQL de produção: reembolso pronto para pagar (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]);
    execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`]);
    push(schemaDeAntes(), SCHEMA);
    expect(colunas(SCHEMA, "despesas_campo")).not.toMatch(/reembolso_conta_id/);
    expect(sql(`SELECT to_regclass('${SCHEMA}.colaborador_pagamento_eventos') IS NULL`)).toBe("t");
    // Linhas que já existem (como na produção), uma em cada tabela que ganha coluna
    sql(`SET session_replication_role = replica;
      INSERT INTO "configuracoes" ("id", "empresa_id") VALUES ('cf1', 'e1');
      INSERT INTO "clientes" ("id", "empresa_id", "nome", "cpf_cnpj", "atualizado_em") VALUES ('c1', 'e1', 'Cliente', '00000000000191', now());
      INSERT INTO "contratos" ("id", "empresa_id", "cliente_id", "numero", "tipo", "data_inicio", "atualizado_em") VALUES ('ct1', 'e1', 'c1', 'CT-1', 'MANUTENCAO_PREVENTIVA', now(), now());
      INSERT INTO "tecnicos" ("id", "empresa_id", "nome", "cpf", "telefone", "pix_chave", "banco", "atualizado_em") VALUES ('t1', 'e1', 'Técnico', '52998224725', '11999990000', '52998224725', '341', now());
      INSERT INTO "contas_pagar" ("id", "empresa_id", "numero", "descricao", "fornecedor", "valor_total", "saldo_restante", "atualizado_em") VALUES ('cp1', 'e1', 'CP-1', 'Reembolso antigo', 'Técnico', 187.4, 187.4, now());
      INSERT INTO "despesas_campo" ("id", "empresa_id", "tecnico_id", "usuario_id", "categoria", "valor", "data", "pagamento", "status", "conta_pagar_id", "client_id", "atualizado_em")
        VALUES ('d1', 'e1', 't1', 'u1', 'COMBUSTIVEL', 187.4, '2026-11-10', 'PROPRIO', 'APROVADA', 'cp1', 'k1', now());`);
    for (const t of Object.keys(NOVAS)) ANTES[t] = linhas(t);
    psql(["-f", ARQUIVO]);
    psql(["-f", ARQUIVO]); // 2ª vez: idempotente
    push("prisma/schema.prisma", PRISMA);
  }, 240_000);
  afterAll(() => {
    if (process.env.MANTER_SCHEMA) return;
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`]);
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${PRISMA} CASCADE;`]);
  });

  it("as sete tabelas ficam IDÊNTICAS às do Prisma (colunas, tipos, padrões, índices e chaves)", () => {
    for (const t of TABELAS) {
      expect(colunas(SCHEMA, t), t).toBe(colunas(PRISMA, t));
      expect(indices(SCHEMA, t), t).toBe(indices(PRISMA, t));
      expect(chaves(SCHEMA, t), t).toBe(chaves(PRISMA, t));
    }
  });

  it("nenhuma linha que já existia muda: as colunas novas nascem vazias (ou no padrão 'nada muda') e a aprovação antiga fica na conta 1-1", () => {
    for (const [t, novas] of Object.entries(NOVAS)) {
      const agora = JSON.parse(linhas(t)) as Record<string, unknown>[];
      const antes = JSON.parse(ANTES[t]) as Record<string, unknown>[];
      expect(agora.length, t).toBe(antes.length);
      agora.forEach((l, i) => {
        const resto = Object.fromEntries(Object.entries(l).filter(([k]) => !(k in novas)));
        expect(resto, t).toEqual(antes[i]);
        for (const [k, v] of Object.entries(novas)) expect(l[k], `${t}.${k}`).toEqual(v);
      });
    }
    expect(sql(`SELECT conta_pagar_id FROM "despesas_campo" WHERE id = 'd1'`)).toBe("cp1");
    expect(sql(`SELECT count(*) FROM "colaborador_pagamento_eventos"`)).toBe("0");
  });

  it("o arquivo só acrescenta: nada de DROP, DELETE, UPDATE, ALTER COLUMN, nem perfil de acesso", () => {
    // "ON DELETE SET NULL/CASCADE ON UPDATE CASCADE" é parte da chave estrangeira, não um comando
    const corpo = fs.readFileSync(ARQUIVO, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").replace(/ON (DELETE|UPDATE) (SET NULL|CASCADE)/g, "");
    expect(corpo).not.toMatch(/\b(DROP|DELETE|UPDATE|TRUNCATE|RENAME|GRANT|REVOKE)\b/i);
    expect(corpo).not.toMatch(/ALTER COLUMN/i);
    expect(corpo).not.toMatch(/perfis_acesso/i);
    for (const l of corpo.split("\n").filter((x) => /ADD COLUMN/.test(x))) expect(l).toMatch(/IF NOT EXISTS/);
  });
});
