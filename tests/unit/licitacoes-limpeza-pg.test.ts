/**
 * Limpeza do módulo-fantasma "licitacoes" — com o cadastro de perfis de verdade num PostgreSQL real.
 *
 * A regra: a chave de um módulo que saiu do sistema não viaja no token e não é REGRAVADA quando alguém salva o
 * perfil — mas o banco NÃO é varrido. Um perfil antigo que ninguém tocou continua exatamente como estava
 * (nada de UPDATE em massa em dado de cliente). Dados fictícios.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/licitacoes-limpeza-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesDoUsuario, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_licitacoes_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 90_000 });

const ROTAS = { lista: "api/cadastros/[entidade]", item: "api/cadastros/[entidade]/[id]" } as const;

async function chamar(rota: keyof typeof ROTAS, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/${ROTAS[rota]}/route`);
  const req = new NextRequest("http://localhost/api/x", {
    method: metodo, headers: { "Content-Type": "application/json" },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await (mod as any)[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const FANTASMA = { visualizar: true, gerenciar: true };
const comFantasma = (): Record<string, any> => ({ ...montarPermissoes({ financeiro: ["visualizar", "contasReceber"] }), licitacoes: FANTASMA });

describe.skipIf(!URL_PG)("licitacoes: limpa no código, sem varrer o banco (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/${r}/route`)));

    await prisma.empresa.create({ data: { id: "e1", nome: "Clima Teste LTDA", cnpj: "11.111.111/0001-11", email: "e1@ficticio.test" } });
    await prisma.usuario.create({ data: { id: "uAdmin", empresaId: "e1", nome: "Admin Teste", email: "admin@ficticio.test", senha: "x", role: "ADMIN" } });
    // Dois perfis gravados ANTES (com a chave antiga): um que vai ser salvo de novo, outro que ninguém toca
    await prisma.perfilAcesso.createMany({ data: [
      { id: "pSalvo", empresaId: "e1", nome: "Financeiro antigo", tipo: "FINANCEIRO", permissoes: comFantasma() },
      { id: "pIntocado", empresaId: "e1", nome: "Financeiro intocado", tipo: "FINANCEIRO", permissoes: comFantasma() },
    ] });
    sessao.atual = { user: { id: "uAdmin", name: "Admin Teste", email: "admin@ficticio.test", empresaId: "e1", role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("salvar um perfil antigo não regrava a chave fantasma — e o resto das permissões fica igual", async () => {
    const antes = (await prisma.perfilAcesso.findUnique({ where: { id: "pSalvo" } })).permissoes;
    const r = await chamar("item", "PUT", { entidade: "perfis-acesso", id: "pSalvo" }, { nome: "Financeiro antigo", tipo: "FINANCEIRO", cor: "#A16207", permissoes: antes });
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    const depois = (await prisma.perfilAcesso.findUnique({ where: { id: "pSalvo" } })).permissoes;
    expect(depois.licitacoes).toBeUndefined();
    const { licitacoes: _fora, ...semFantasma } = antes;
    expect(depois).toEqual(semFantasma);
  });

  it("criar um perfil com a chave fantasma no corpo grava sem ela", async () => {
    const r = await chamar("lista", "POST", { entidade: "perfis-acesso" }, { nome: "Novo com chave velha", tipo: "PERSONALIZADO", cor: "#A16207", permissoes: comFantasma() });
    expect(r.status, JSON.stringify(r.json)).toBeLessThan(300);
    const criado = await prisma.perfilAcesso.findFirst({ where: { empresaId: "e1", nome: "Novo com chave velha" } });
    expect(criado.permissoes.licitacoes).toBeUndefined();
    expect(criado.permissoes.financeiro.contasReceber).toBe(true);
  });

  it("o perfil que ninguém salvou continua EXATAMENTE como estava (o banco não é varrido)", async () => {
    const p = await prisma.perfilAcesso.findUnique({ where: { id: "pIntocado" } });
    expect(p.permissoes).toEqual(comFantasma());
  });

  it("no login a chave fantasma fica fora do token, mesmo com o perfil intocado", async () => {
    const p = await prisma.perfilAcesso.findUnique({ where: { id: "pIntocado" } });
    const token = permissoesDoUsuario({ role: "FINANCEIRO", perfilAcesso: { ativo: true, permissoes: p.permissoes } });
    expect(token.licitacoes).toBeUndefined();
    expect(token.financeiro).toEqual(comFantasma().financeiro);
  });
});
