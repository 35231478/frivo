/**
 * Varredura 16/12, CO-21 pelo PostgreSQL real: a lista de Orçamentos só oferece o Tipo (filtro e coluna) quando a
 * empresa da sessão tem alguma proposta de contrato, de qualquer situação. A proposta de outra empresa não conta.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/orcamentos-tipo-lista-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_orc_tipo_lista_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("CO-21: o Tipo da lista de Orçamentos (PostgreSQL real)", () => {
  let prisma: any;
  let tipos: typeof import("@/lib/orcamentos/tipos-lista-server");
  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    tipos = await import("@/lib/orcamentos/tipos-lista-server");
    for (const [id, cnpj] of [["e1", "45.678.912/0001-55"], ["e2", "45.678.912/0002-36"], ["e3", "45.678.912/0003-17"]]) {
      await prisma.empresa.create({ data: { id, nome: `Empresa ${id} (fictícia)`, cnpj, email: `${id}@x.test` } });
      await prisma.usuario.create({ data: { id: `u${id}`, empresaId: id, nome: "Ana", email: `ana-${id}@x.test`, senha: "x", role: "ADMIN" } });
      await prisma.cliente.create({ data: { id: `c${id}`, empresaId: id, nome: "Hospital (fictício)", cpfCnpj: id } });
    }
    const orc = (id: string, empresaId: string, tipo: string, extra: Record<string, unknown> = {}) => ({
      id, empresaId, clienteId: `c${empresaId}`, codigo: `ORC-${id}`, nome: id, criadoPorId: `u${empresaId}`, tipo, tokenPublico: `tk-${id}`, ...extra,
    });
    await prisma.orcamento.createMany({ data: [
      orc("o1", "e1", "COMUM"), orc("o2", "e1", "COMUM"),                         // e1: só orçamentos
      orc("o3", "e2", "COMUM"), orc("p1", "e2", "PROPOSTA_CONTRATO", { status: "CANCELADO" }), // e2: uma proposta, cancelada
      orc("p2", "e3", "PROPOSTA_CONTRATO"),                                          // e3: só a proposta
    ] });
  }, 240_000);
  afterAll(async () => { await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("sem proposta de contrato na empresa: sem tipos (o filtro e a coluna somem), mesmo com proposta em outra empresa", async () => {
    expect(await tipos.tiposDaListaOrcamentos("e1")).toEqual([]);
  });

  it("com proposta de contrato (até cancelada): os dois tipos, como antes", async () => {
    const esperado = [{ value: "COMUM", label: "Orçamento" }, { value: "PROPOSTA_CONTRATO", label: "Proposta de Contrato" }];
    expect(await tipos.tiposDaListaOrcamentos("e2")).toEqual(esperado);
    expect(await tipos.tiposDaListaOrcamentos("e3")).toEqual(esperado);
  });

  it("empresa sem orçamento nenhum: sem tipos", async () => {
    expect(await tipos.tiposDaListaOrcamentos("e-inexistente")).toEqual([]);
  });
});
