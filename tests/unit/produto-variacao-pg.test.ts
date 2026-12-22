/**
 * Frente F (item 6): variação de produto pela rota real, num PostgreSQL real (schema descartável). Dados fictícios.
 *  - salvar cria um produto por combinação, com o próximo código, os dados do principal e o preço da tela (vazio = o do principal);
 *  - salvar de novo não duplica; muda preço (vazio = o do principal) e GTIN; a combinação que sai fica inativa (não apaga); volta e reativa;
 *  - sem atributos: todas inativas e o principal fica sem atributos;
 *  - a variação não ganha variações (409); GTIN inválido = 400 e nada gravado;
 *  - multiempresa: produto de outra empresa = 404; RBAC: ver com Configurações › Visualizar, salvar só com Gerenciar.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/produto-variacao-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_variacao_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const GERENTE = montarPermissoes({ configuracoes: ["visualizar", "gerenciar"] });
const como = (id: string, permissoes: any, empresaId = "e1") => { sessao.atual = { user: { id, name: id, email: `${id}@ficticio.test`, empresaId, role: "OPERADOR", permissoes, tecnicoId: null } }; };

async function rota(metodo: "GET" | "PUT", id: string, corpo?: unknown) {
  const mod = await import("@/app/api/produtos/[id]/variacoes/route");
  const req = new NextRequest("http://localhost/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await (mod as any)[metodo](req, { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json().catch(() => null) as any };
}

const CAP = { nome: "Capacidade", valores: ["9.000", "12.000"] };
const COR = { nome: "Cor", valores: ["Branco"] };

describe.skipIf(!URL_PG)("Variação de produto (PostgreSQL real)", () => {
  let prisma: any;
  const variacoes = () => prisma.produto.findMany({ where: { produtoPaiId: "p-ar" }, orderBy: { codigo: "asc" } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
  }, 180_000);
  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => {
    await prisma.produto.deleteMany({ where: { produtoPaiId: { not: null } } });
    for (const t of ["produto", "categoriaProduto", "usuario", "empresa"]) await prisma[t].deleteMany({});
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12345678000190", email: "e@clima.ficticio" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98765432000110", email: "o@outra.ficticio" },
    ] });
    await prisma.categoriaProduto.create({ data: { id: "cat", empresaId: "e1", nome: "Equipamentos" } });
    await prisma.produto.createMany({ data: [
      { id: "p-ar", empresaId: "e1", codigo: 10, nome: "Ar split Inverter", unidade: "un", valorPadrao: 2890, uso: "PECA", categoriaProdutoId: "cat", fabricante: "Fab", ncm: "84151011", controlaEstoque: true },
      { id: "p-outro", empresaId: "e1", codigo: 11, nome: "Filtro", unidade: "un" },
      { id: "p-e2", empresaId: "e2", codigo: 1, nome: "Da outra", unidade: "un" },
    ] });
    como("u1", GERENTE);
  });

  it("cria uma variação por combinação, com código novo, dados do principal e o preço da tela", async () => {
    const vazio = await rota("GET", "p-ar");
    expect(vazio).toMatchObject({ status: 200, json: { atributos: [], variacoes: [], principal: null } });
    const chave12 = "capacidade=12.000|cor=branco";
    const r = await rota("PUT", "p-ar", { atributos: [CAP, COR], variacoes: [{ chave: "capacidade=9.000|cor=branco", valorPadrao: null, gtin: null }, { chave: chave12, valorPadrao: "3.290,00", gtin: "7891234567895" }] });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toMatchObject({ criadas: 2, atualizadas: 0, inativadas: 0 });
    const vs = await variacoes();
    expect(vs.map((v: any) => [v.codigo, v.nome, Number(v.valorPadrao), v.gtin, v.ativo])).toEqual([
      [12, "Ar split Inverter · 9.000 · Branco", 2890, null, true],
      [13, "Ar split Inverter · 12.000 · Branco", 3290, "7891234567895", true],
    ]);
    expect(vs[0]).toMatchObject({ empresaId: "e1", unidade: "un", uso: "PECA", categoriaProdutoId: "cat", fabricante: "Fab", ncm: "84151011", controlaEstoque: true, variacaoValores: { Capacidade: "9.000", Cor: "Branco" } });
    expect(Number(vs[0].saldo)).toBe(0);
    expect((await prisma.produto.findUnique({ where: { id: "p-ar" } })).variacaoAtributos).toEqual([CAP, COR]);
    const daVariacao = await rota("GET", vs[0].id);
    expect(daVariacao.json).toMatchObject({ principal: { id: "p-ar", nome: "Ar split Inverter" }, variacoes: [] });
  });

  it("salvar de novo não duplica; a que sai fica inativa; voltar reativa; sem atributos, todas inativas", async () => {
    await rota("PUT", "p-ar", { atributos: [CAP], variacoes: [] });
    const r2 = await rota("PUT", "p-ar", { atributos: [{ nome: "capacidade", valores: ["9.000"] }], variacoes: [{ chave: "capacidade=9.000", valorPadrao: 2500 }] });
    expect(r2.json).toMatchObject({ criadas: 0, atualizadas: 1, inativadas: 1 });
    let vs = await variacoes();
    expect(vs.map((v: any) => [v.nome, v.ativo, Number(v.valorPadrao)])).toEqual([["Ar split Inverter · 9.000", true, 2500], ["Ar split Inverter · 12.000", false, 2890]]);
    const r3 = await rota("PUT", "p-ar", { atributos: [CAP], variacoes: [{ chave: "capacidade=9.000", valorPadrao: null }] });
    expect(r3.json).toMatchObject({ criadas: 0, atualizadas: 2, inativadas: 0 });
    vs = await variacoes();
    expect(vs.every((v: any) => v.ativo)).toBe(true);
    expect(vs).toHaveLength(2);
    expect(Number(vs[0].valorPadrao)).toBe(2890); // preço apagado na tela = o do principal
    const r4 = await rota("PUT", "p-ar", { atributos: [], variacoes: [] });
    expect(r4.json).toMatchObject({ inativadas: 2, atributos: [] });
    expect((await variacoes()).every((v: any) => !v.ativo)).toBe(true);
    expect((await prisma.produto.findUnique({ where: { id: "p-ar" } })).variacaoAtributos).toBeNull();
  });

  it("variação não tem variações; GTIN inválido e atributo errado = 400 sem gravar", async () => {
    await rota("PUT", "p-ar", { atributos: [CAP], variacoes: [] });
    const [v] = await variacoes();
    expect((await rota("PUT", v.id, { atributos: [COR], variacoes: [] })).status).toBe(409);
    const ruim = await rota("PUT", "p-outro", { atributos: [COR], variacoes: [{ chave: "cor=branco", gtin: "123" }] });
    expect(ruim).toMatchObject({ status: 400, json: { erro: expect.stringMatching(/Filtro · Branco: EAN inválido/) } });
    expect(await prisma.produto.count({ where: { produtoPaiId: "p-outro" } })).toBe(0);
    expect((await rota("PUT", "p-outro", { atributos: [{ nome: "", valores: ["x"] }], variacoes: [] })).status).toBe(400);
  });

  it("multiempresa e permissão", async () => {
    expect((await rota("GET", "p-e2")).status).toBe(404);
    expect((await rota("PUT", "p-e2", { atributos: [COR], variacoes: [] })).status).toBe(404);
    expect(await prisma.produto.count({ where: { produtoPaiId: "p-e2" } })).toBe(0);
    como("u2", montarPermissoes({ configuracoes: ["visualizar"] }));
    expect((await rota("GET", "p-ar")).status).toBe(200);
    expect((await rota("PUT", "p-ar", { atributos: [COR], variacoes: [] })).status).toBe(403);
    como("u3", montarPermissoes({ estoque: ["visualizar"] }));
    expect((await rota("GET", "p-ar")).status).toBe(403);
    expect(await prisma.produto.count({ where: { produtoPaiId: "p-ar" } })).toBe(0);
  });
});
