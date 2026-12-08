/**
 * Clientes escolhidos na própria tabela de preços (pedido do Edione, 07/12) — a rota real
 * `/api/cadastros/tabelas-preco/[id]/clientes` num PostgreSQL real (schema descartável). Prova:
 *  - GET: os ligados (ativos e inativos); ?q=: clientes ativos da empresa, com a tabela de hoje;
 *  - PUT com a lista completa: entra quem está (saindo da tabela que tinha), sai quem não está (fica sem tabela);
 *  - tabela inativa não recebe cliente novo, mas pode perder;
 *  - empresa sempre da sessão: tabela ou cliente de outra empresa não são tocados;
 *  - RBAC: ver pede ver clientes; gravar pede Configurações › Gerenciar E Clientes › Editar.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/tabela-preco-clientes-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_tabela_clientes_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const logar = (empresaId = "e1", perms?: Record<string, string[]>) => {
  sessao.atual = { user: {
    id: `u-${empresaId}`, name: "Ana", email: "ana@x.com", empresaId, role: perms ? "OPERADOR" : "ADMIN",
    permissoes: perms ? montarPermissoes(perms as any) : permissoesTotais(), tecnicoId: null,
  } };
};
const ctx = (id: string, entidade = "tabelas-preco") => ({ params: Promise.resolve({ entidade, id }) });
async function ver(id: string, q?: string, entidade?: string) {
  const mod = await import("@/app/api/cadastros/[entidade]/[id]/clientes/route");
  const url = `http://localhost/api/x${q !== undefined ? `?q=${encodeURIComponent(q)}` : ""}`;
  const res: Response = await mod.GET(new NextRequest(url), ctx(id, entidade));
  return { status: res.status, json: await res.json() };
}
async function gravar(id: string, clienteIds: unknown) {
  const mod = await import("@/app/api/cadastros/[entidade]/[id]/clientes/route");
  const res: Response = await mod.PUT(new NextRequest("http://localhost/api/x", { method: "PUT", body: JSON.stringify({ clienteIds }) }), ctx(id));
  return { status: res.status, json: await res.json() };
}

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Clientes da tabela de preços, escolhidos na tabela (PostgreSQL real)", () => {
  let prisma: any;
  const tabelaDe = async (id: string) => (await prisma.cliente.findUnique({ where: { id }, select: { tabelaPrecoId: true } })).tabelaPrecoId;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=8`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.tabelaPreco.createMany({ data: [
      { id: "t-hosp", empresaId: "e1", nome: "Hospital 2026" },
      { id: "t-shop", empresaId: "e1", nome: "Contrato Shopping" },
      { id: "t-velha", empresaId: "e1", nome: "Tabela 2023", ativo: false },
      { id: "t-e2", empresaId: "e2", nome: "Da outra empresa" },
    ] });
  });

  beforeEach(async () => {
    logar();
    await prisma.cliente.deleteMany({});
    await prisma.cliente.createMany({ data: [
      { id: "c-hosp", empresaId: "e1", nome: "Hospital Central", cpfCnpj: "11111111000111", tabelaPrecoId: "t-hosp" },
      { id: "c-hosp-inativo", empresaId: "e1", nome: "Hospital Anexo", cpfCnpj: "11111111000122", tabelaPrecoId: "t-hosp", ativo: false },
      { id: "c-shop", empresaId: "e1", nome: "Shopping Norte", nomeFantasia: "Norte Mall", cpfCnpj: "22222222000122", tabelaPrecoId: "t-shop" },
      { id: "c-sem", empresaId: "e1", nome: "Padaria Pão Quente", cpfCnpj: "33.333.333/0001-33" },
      { id: "c-velha", empresaId: "e1", nome: "Escola", cpfCnpj: "44444444000144", tabelaPrecoId: "t-velha" },
      { id: "c-e2", empresaId: "e2", nome: "Hospital da outra", cpfCnpj: "55555555000155", tabelaPrecoId: "t-e2" },
    ] });
  });

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("GET: os ligados à tabela, ativos primeiro, com o inativo junto", async () => {
    const r = await ver("t-hosp");
    expect(r.status).toBe(200);
    expect(r.json.clientes.map((c: any) => [c.id, c.ativo])).toEqual([["c-hosp", true], ["c-hosp-inativo", false]]);
    expect(r.json.clientes[0].tabelaAtual).toEqual({ id: "t-hosp", nome: "Hospital 2026" });
  });

  it("GET ?q=: só clientes ativos da empresa, pelo nome, fantasia ou documento, com a tabela de hoje", async () => {
    const nome = await ver("t-hosp", "hospital");
    expect(nome.json.clientes.map((c: any) => c.id)).toEqual(["c-hosp"]); // nem o inativo, nem o da outra empresa
    expect((await ver("t-hosp", "mall")).json.clientes.map((c: any) => [c.id, c.tabelaAtual?.nome])).toEqual([["c-shop", "Contrato Shopping"]]);
    expect((await ver("t-hosp", "33.333")).json.clientes.map((c: any) => c.id)).toEqual(["c-sem"]);
    expect((await ver("t-hosp", "")).json.clientes.map((c: any) => c.id)).toEqual(["c-velha", "c-hosp", "c-sem", "c-shop"]);
  });

  it("PUT: entra quem está na lista (saindo da tabela que tinha) e sai quem não está (fica sem tabela)", async () => {
    const r = await gravar("t-hosp", ["c-hosp-inativo", "c-shop", "c-sem"]);
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ ok: true, adicionados: 2, removidos: 1 });
    expect(await tabelaDe("c-hosp")).toBeNull();
    expect(await tabelaDe("c-hosp-inativo")).toBe("t-hosp");
    expect(await tabelaDe("c-shop")).toBe("t-hosp");
    expect(await tabelaDe("c-sem")).toBe("t-hosp");
    expect(await tabelaDe("c-velha")).toBe("t-velha"); // de fora da lista e de outra tabela: não muda
  });

  it("PUT: a mesma lista de novo não muda nada; lista vazia tira todos", async () => {
    expect((await gravar("t-hosp", ["c-hosp", "c-hosp-inativo"])).json).toEqual({ ok: true, adicionados: 0, removidos: 0 });
    expect((await gravar("t-hosp", [])).json).toEqual({ ok: true, adicionados: 0, removidos: 2 });
    expect(await tabelaDe("c-hosp")).toBeNull();
  });

  it("tabela inativa não recebe cliente novo, mas pode perder os que tem", async () => {
    const novo = await gravar("t-velha", ["c-velha", "c-sem"]);
    expect(novo.status).toBe(400);
    expect(await tabelaDe("c-sem")).toBeNull();
    expect((await gravar("t-velha", [])).status).toBe(200);
    expect(await tabelaDe("c-velha")).toBeNull();
  });

  it("multiempresa: tabela de outra empresa é 404, cliente de outra empresa não entra", async () => {
    expect((await ver("t-e2")).status).toBe(404);
    expect((await gravar("t-e2", ["c-sem"])).status).toBe(404);
    const r = await gravar("t-hosp", ["c-hosp", "c-e2"]);
    expect(r.status).toBe(400);
    expect(await tabelaDe("c-e2")).toBe("t-e2");
    expect(await tabelaDe("c-hosp")).toBe("t-hosp");
  });

  it("dados inválidos e entidade errada", async () => {
    expect((await gravar("t-hosp", "c-sem")).status).toBe(400);
    expect((await gravar("t-hosp", [1, 2])).status).toBe(400);
    expect((await ver("t-hosp", undefined, "servicos")).status).toBe(404);
  });

  it("RBAC: ver pede Clientes › Ver; gravar pede Configurações › Gerenciar e Clientes › Editar", async () => {
    sessao.atual = null;
    expect((await ver("t-hosp")).status).toBe(401);
    logar("e1", { configuracoes: ["visualizar", "gerenciar"] });
    expect((await ver("t-hosp")).status).toBe(403);
    expect((await gravar("t-hosp", [])).status).toBe(403);
    logar("e1", { clientes: ["visualizar", "editar"] });
    expect((await ver("t-hosp")).status).toBe(200);
    expect((await gravar("t-hosp", [])).status).toBe(403);
    logar("e1", { clientes: ["visualizar", "editar"], configuracoes: ["visualizar", "gerenciar"] });
    expect((await gravar("t-hosp", ["c-hosp"])).status).toBe(200);
    expect(await tabelaDe("c-hosp-inativo")).toBeNull();
  });
});
