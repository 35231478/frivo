/**
 * Ficha da OS, parte 5b — os dois SQL do perfil pronto "Administrativo":
 *  - prisma/sql/2027-05-15_perfil_administrativo.sql (de produção, antes do merge): só acrescenta 'ADMINISTRATIVO' no fim
 *    do enum "TipoPerfilAcesso", idempotente; nenhum perfil muda; o enum fica igual ao do Prisma;
 *  - prisma/sql/2027-05-15_perfil_administrativo_empresas.sql (à mão, se o Edione quiser): cria o perfil nas empresas que
 *    ainda não têm, IGUAL ao da empresa nova (lib/empresa/padroes › perfisPadrao), sem tocar em nenhum perfil existente;
 *    rodar de novo não cria nada.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/sql-perfil-administrativo
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { perfisPadrao, DESCRICAO_ADMINISTRATIVO } from "@/lib/empresa/padroes";
import { CORES_PERFIL } from "@/lib/permissoes";

const URL = process.env.PG_TESTE_URL;
const RAIZ = path.resolve(__dirname, "../..");
const ENUM = path.join(RAIZ, "prisma/sql/2027-05-15_perfil_administrativo.sql");
const EMPRESAS = path.join(RAIZ, "prisma/sql/2027-05-15_perfil_administrativo_empresas.sql");
const SCHEMA = `teste_sql_perfil_adm_${process.pid}`;
const SCHEMA_PRISMA = `teste_sql_perfil_adm_prisma_${process.pid}`;
const semComentarios = (f: string) => readFileSync(f, "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
const administrativo = () => perfisPadrao().find((p) => p.tipo === "ADMINISTRATIVO")!;

function psql(args: string[], schema = SCHEMA) {
  return execFileSync("psql", [URL!, "-v", "ON_ERROR_STOP=1", "-q", "-At", ...args], {
    env: { ...process.env, PGOPTIONS: `--search_path=${schema} --client_min_messages=warning` }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
  }).trim();
}
const sql = (q: string, schema = SCHEMA) => psql(["-c", q], schema);
const valoresDoEnum = (schema = SCHEMA) => sql(`SELECT string_agg(e.enumlabel, ',' ORDER BY e.enumsortorder) FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid JOIN pg_namespace n ON n.oid = t.typnamespace WHERE t.typname = 'TipoPerfilAcesso' AND n.nspname = '${schema}'`, schema);

/** A garantia de cortesia, o fechar mês (23/12), o aprovar pagamento, o aprovar desconto, o aprovar despesas de campo, o ver o mapa, o cadastrar produtos e o lançar notas (24/12) nascem desligados: no perfil gravado pelo SQL, de antes dela, a ausência vale desligada */
function semGarantia() {
  const { garantiaCortesia, ...ordens } = administrativo().permissoes.ordens as Record<string, boolean>;
  const { fecharMes, aprovarPagamento, ...financeiro } = administrativo().permissoes.financeiro as Record<string, boolean>;
  const { aprovarDespesas, verMapa, ...equipes } = administrativo().permissoes.equipes as Record<string, boolean>;
  const { cadastrarProdutos, ...estoque } = administrativo().permissoes.estoque as Record<string, boolean>;
  const { lancarNotas, ...compras } = administrativo().permissoes.compras as Record<string, boolean>;
  const { aprovarDesconto, ...orcamentos } = administrativo().permissoes.orcamentos as Record<string, boolean>;
  expect([garantiaCortesia, fecharMes, aprovarPagamento, aprovarDespesas, verMapa, cadastrarProdutos, lancarNotas, aprovarDesconto]).toEqual(Array(8).fill(false));
  return { ...administrativo().permissoes, ordens, financeiro, equipes, estoque, compras, orcamentos };
}

describe("SQL do perfil Administrativo: o que cada arquivo faz (leitura)", () => {
  it("o de produção só acrescenta o valor do enum, dentro de BEGIN/COMMIT", () => {
    const corpo = semComentarios(ENUM);
    expect(corpo).toMatch(/^\s*BEGIN;/m);
    expect(corpo).toMatch(/^\s*COMMIT;/m);
    expect(corpo).toContain(`ALTER TYPE "TipoPerfilAcesso" ADD VALUE IF NOT EXISTS 'ADMINISTRATIVO';`);
    expect(corpo).not.toMatch(/\b(CREATE|UPDATE|DELETE|INSERT|DROP|TRUNCATE|ALTER TABLE|RENAME)\b/i);
  });
  it("o das empresas só insere (nenhum UPDATE ou DELETE), com o mesmo perfil da empresa nova", () => {
    const corpo = semComentarios(EMPRESAS);
    expect(corpo).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|ALTER)\b/i);
    expect(corpo.match(/INSERT INTO/g)).toHaveLength(1);
    const json = corpo.match(/'(\{"dashboard".*\})'::jsonb/)?.[1];
    expect(JSON.parse(json!)).toEqual(semGarantia());
    expect(corpo).toContain(`'${DESCRICAO_ADMINISTRATIVO}'`);
    expect(corpo).toContain(`'${CORES_PERFIL.ADMINISTRATIVO}'`);
  });
  it("o Prisma tem o valor no fim do enum, como o ADD VALUE deixa (depois dele, só o CONTADOR, que veio depois)", () => {
    const schema = readFileSync(path.join(RAIZ, "prisma/schema.prisma"), "utf8");
    const bloco = schema.match(/enum TipoPerfilAcesso \{([^}]*)\}/)![1].split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("//"));
    expect(bloco).toEqual(["ADMINISTRADOR", "SUPERVISOR", "FINANCEIRO", "TECNICO", "AUXILIAR", "PERSONALIZADO", "ADMINISTRATIVO", "CONTADOR"]);
  });
});

describe.skipIf(!URL)("SQL do perfil Administrativo (PostgreSQL real)", () => {
  beforeAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `CREATE SCHEMA ${SCHEMA};`, "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_PRISMA} CASCADE;`, "-c", `CREATE SCHEMA ${SCHEMA_PRISMA};`], { stdio: "pipe" });
    // produção HOJE: o enum sem o valor novo, com perfis de todos os tipos
    sql(`
      CREATE TYPE "TipoPerfilAcesso" AS ENUM ('ADMINISTRADOR', 'SUPERVISOR', 'FINANCEIRO', 'TECNICO', 'AUXILIAR', 'PERSONALIZADO');
      CREATE TABLE "perfis_acesso" ("id" TEXT PRIMARY KEY, "nome" TEXT NOT NULL, "tipo" "TipoPerfilAcesso" NOT NULL DEFAULT 'PERSONALIZADO');
      INSERT INTO perfis_acesso VALUES ('p1', 'Administrador', 'ADMINISTRADOR'), ('p2', 'Financeiro', 'FINANCEIRO'), ('p3', 'Vendas', 'PERSONALIZADO');
    `);
    const url = `${URL}${URL!.includes("?") ? "&" : "?"}schema=${SCHEMA_PRISMA}`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
  }, 180_000);
  afterAll(() => {
    execFileSync("psql", [URL!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`, "-c", `DROP SCHEMA IF EXISTS ${SCHEMA_PRISMA} CASCADE;`], { stdio: "pipe" });
  });

  it("o enum ganha 'ADMINISTRATIVO' no fim, uma vez só (três rodadas); nenhum perfil muda; igual ao do Prisma", () => {
    const antes = sql(`SELECT string_agg(id || '=' || nome || '=' || tipo, ',' ORDER BY id) FROM perfis_acesso`);
    for (let i = 0; i < 3; i++) psql(["-f", ENUM]);
    expect(valoresDoEnum()).toBe("ADMINISTRADOR,SUPERVISOR,FINANCEIRO,TECNICO,AUXILIAR,PERSONALIZADO,ADMINISTRATIVO");
    expect(sql(`SELECT string_agg(id || '=' || nome || '=' || tipo, ',' ORDER BY id) FROM perfis_acesso`)).toBe(antes);
    // O CONTADOR é de um SQL posterior (2027-06-25_perfil_contador.sql: tests/unit/sql-perfil-contador)
    expect(`${valoresDoEnum()},CONTADOR`).toBe(valoresDoEnum(SCHEMA_PRISMA));
  });

  it("o das empresas: cria o perfil só onde falta, igual ao da empresa nova; rodar de novo não cria nada", () => {
    const s = SCHEMA_PRISMA;
    sql(`
      INSERT INTO empresas (id, nome, cnpj, email, atualizado_em) VALUES
        ('e1', 'Sem o perfil (fictícia)', '1', 'e1@ficticio.test', now()),
        ('e2', 'Já tem pelo nome (fictícia)', '2', 'e2@ficticio.test', now()),
        ('e3', 'Já tem pelo tipo (fictícia)', '3', 'e3@ficticio.test', now());
      INSERT INTO perfis_acesso (id, empresa_id, nome, tipo, permissoes, atualizado_em) VALUES
        ('x1', 'e1', 'Financeiro', 'FINANCEIRO', '{}', now()),
        ('x2', 'e2', '  ADMINISTRATIVO ', 'PERSONALIZADO', '{"ordens":{"visualizar":true}}', now()),
        ('x3', 'e3', 'Auxiliar de escritório', 'ADMINISTRATIVO', '{}', now());
    `, s);
    const existentes = () => sql(`SELECT md5(string_agg(t::text, '|' ORDER BY t.id)) FROM perfis_acesso t WHERE id IN ('x1', 'x2', 'x3')`, s);
    const antes = existentes();
    const saida1 = psql(["-f", EMPRESAS], s);
    expect(saida1.split("\n")[0]).toBe("1"); // a conferência: uma empresa ganha o perfil
    psql(["-f", EMPRESAS], s);
    expect(existentes()).toBe(antes);
    expect(sql(`SELECT string_agg(empresa_id || '=' || nome, ',' ORDER BY empresa_id, nome) FROM perfis_acesso`, s))
      .toBe("e1=Administrativo,e1=Financeiro,e2=  ADMINISTRATIVO ,e3=Auxiliar de escritório");
    const criado = JSON.parse(sql(`SELECT json_build_object('nome', nome, 'descricao', descricao, 'tipo', tipo, 'cor', cor, 'ativo', ativo, 'padraoSistema', padrao_sistema, 'permissoes', permissoes) FROM perfis_acesso WHERE empresa_id = 'e1' AND tipo = 'ADMINISTRATIVO'`, s));
    const p = administrativo();
    expect(criado).toEqual({ nome: p.nome, descricao: p.descricao, tipo: "ADMINISTRATIVO", cor: p.cor, ativo: true, padraoSistema: true, permissoes: semGarantia() });
  });
});
