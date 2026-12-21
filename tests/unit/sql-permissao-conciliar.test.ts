/**
 * Conciliação PR5: o SQL de DADO que liga "Financeiro › Conciliar extrato" em quem tem "Fluxo de caixa"
 * (prisma/sql/2027-06-26_permissao_conciliar.sql), rodado de verdade num PostgreSQL descartável:
 *  - ganha quem tem fluxoCaixa ligado (ativo ou inativo, em todas as empresas); não ganha quem não tem, quem tem
 *    "false", quem não tem a chave "financeiro"; quem já tem "conciliar" não é tocado;
 *  - as outras chaves do JSON e o "atualizado_em" não mudam;
 *  - a conferência antes/depois por empresa e o "UPDATE n" (n = soma dos "ganham" de antes);
 *  - idempotente (de novo: UPDATE 0 e nada muda);
 *  - o arquivo: um UPDATE só, em "perfis_acesso", dentro de BEGIN/COMMIT, sem INSERT/DELETE/DROP/ALTER.
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-permissao-conciliar
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ARQUIVO = path.join(RAIZ, "prisma/sql/2027-06-26_permissao_conciliar.sql");
const SCHEMA = `teste_perm_conc_sql_${process.pid}`;
const TEXTO = readFileSync(ARQUIVO, "utf8");

function psql(args: string[]) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${SCHEMA} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string) => psql(["-q", "-At", "-c", q]);
/** Roda o arquivo como o PR manda (sem -q): as tabelas da conferência e as etiquetas BEGIN/UPDATE/COMMIT. */
const rodar = () => psql(["-A", "-F", "|", "-f", ARQUIVO]);

const PERFIS: [string, string, string, boolean, unknown][] = [
  // id, empresa, nome, ativo, permissoes
  ["p1", "e1", "Financeiro", true, { financeiro: { visualizar: true, fluxoCaixa: true, contasPagar: true }, clientes: { visualizar: true } }],
  ["p2", "e1", "Gerente inativo", false, { financeiro: { fluxoCaixa: true } }],
  ["p3", "e1", "Já concilia", true, { financeiro: { fluxoCaixa: true, conciliar: true } }],
  ["p4", "e1", "Sem fluxo", true, { financeiro: { visualizar: true, fluxoCaixa: false } }],
  ["p5", "e1", "Técnico", true, { ordens: { visualizar: true } }],
  ["p6", "e2", "Financeiro da outra", true, { financeiro: { fluxoCaixa: true } }],
  ["p7", "e2", "Conciliar sem fluxo", true, { financeiro: { conciliar: true } }],
  ["p8", "e2", "Conciliar desligado", true, { financeiro: { fluxoCaixa: true, conciliar: false } }],
];
const permissoes = () => Object.fromEntries(sql(`SELECT id || '=' || permissoes::text FROM perfis_acesso ORDER BY id`).split("\n").map((l) => {
  const i = l.indexOf("=");
  return [l.slice(0, i), JSON.parse(l.slice(i + 1))];
}));
const atualizados = () => sql(`SELECT id || ' ' || atualizado_em::text FROM perfis_acesso ORDER BY id`);

describe.skipIf(!URL)("SQL de dado: permissão Conciliar para quem tem Fluxo de caixa (PostgreSQL real)", () => {
  let antes: Record<string, any>;
  let atualizadoAntes = "";
  let saida1 = "";
  let saida2 = "";

  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${SCHEMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    sql(`INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES ('e1', 'Alfa Clima', '1', 'a@x', now()), ('e2', 'Beta Frio', '2', 'b@x', now()), ('e3', 'Gama', '3', 'g@x', now())`);
    for (const [id, emp, nome, ativo, p] of PERFIS) {
      sql(`INSERT INTO perfis_acesso (id, empresa_id, nome, ativo, permissoes, atualizado_em) VALUES ('${id}', '${emp}', '${nome}', ${ativo}, '${JSON.stringify(p)}'::jsonb, '2026-01-02 03:04:05')`);
    }
    antes = permissoes();
    atualizadoAntes = atualizados();
    saida1 = rodar();
    saida2 = rodar();
  }, 240_000);
  afterAll(() => { execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("ganha quem tem fluxo de caixa (ativo ou inativo, nas duas empresas), inclusive quem tinha conciliar=false", () => {
    const depois = permissoes();
    for (const id of ["p1", "p2", "p6", "p8"]) expect(depois[id].financeiro.conciliar, id).toBe(true);
  });

  it("não ganha quem não tem fluxo de caixa; quem já tinha não muda; as outras chaves ficam iguais", () => {
    const depois = permissoes();
    for (const id of ["p3", "p4", "p5", "p7"]) expect(depois[id], id).toEqual(antes[id]);
    expect(depois.p5.financeiro).toBeUndefined();
    expect(depois.p1).toEqual({ ...antes.p1, financeiro: { ...antes.p1.financeiro, conciliar: true } });
    expect(depois.p8).toEqual({ financeiro: { fluxoCaixa: true, conciliar: true } });
  });

  it("o atualizado_em não muda", () => {
    expect(atualizados()).toBe(atualizadoAntes);
  });

  it("a conferência antes e depois, por empresa, e o UPDATE com a soma dos que ganham", () => {
    const linhas = saida1.split("\n");
    expect(linhas[0]).toBe("BEGIN");
    const cab = "empresa|ganham Conciliar|já têm Conciliar|perfis da empresa";
    expect(linhas.filter((l) => l === cab)).toHaveLength(2);
    // Antes: Alfa ganha 2 (p1, p2), já tem 1 (p3), 5 perfis; Beta ganha 2 (p6, p8), já tem 1 (p7), 3 perfis.
    // Empresa sem perfil (Gama) não aparece.
    const i = linhas.indexOf(cab);
    expect(linhas.slice(i, i + 4)).toEqual([cab, "Alfa Clima|2|1|5", "Beta Frio|2|1|3", "(2 rows)"]);
    expect(saida1).toMatch(/\nUPDATE 4\n/);
    const j = linhas.lastIndexOf(cab);
    expect(linhas.slice(j, j + 4)).toEqual([cab, "Alfa Clima|0|3|5", "Beta Frio|0|3|3", "(2 rows)"]);
    expect(linhas[linhas.length - 1]).toBe("COMMIT");
    expect(saida1).not.toMatch(/Gama/);
  });

  it("idempotente: de novo, UPDATE 0 e as duas conferências iguais à de depois", () => {
    expect(saida2).toMatch(/\nUPDATE 0\n/);
    expect(saida2.split("\n").filter((l) => l === "Alfa Clima|0|3|5")).toHaveLength(2);
    expect(saida2.split("\n").filter((l) => l === "Beta Frio|0|3|3")).toHaveLength(2);
  });

  it("o arquivo: um UPDATE só, em perfis_acesso, em transação, e nada de INSERT/DELETE/DROP/ALTER", () => {
    const codigo = TEXTO.split("\n").filter((l) => !l.trimStart().startsWith("--")).join("\n");
    expect(codigo.match(/\bUPDATE\b/g)).toHaveLength(1);
    expect(codigo).toMatch(/UPDATE "perfis_acesso"/);
    expect(codigo).not.toMatch(/\b(INSERT|DELETE|DROP|ALTER|TRUNCATE|CREATE)\b/i);
    expect(codigo.trim().startsWith("BEGIN;")).toBe(true);
    expect(codigo.trim().endsWith("COMMIT;")).toBe(true);
    expect(TEXTO).toMatch(/psql "\$DATABASE_URL" -v ON_ERROR_STOP=1 -f prisma\/sql\/2027-06-26_permissao_conciliar\.sql/);
    expect(TEXTO).toMatch(/ANTES do merge/);
  });
});
