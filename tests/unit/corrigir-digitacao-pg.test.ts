/**
 * Correção da digitação (anotação do Edione, 08/12) no SERVIDOR, com as rotas reais e o Prisma real num PostgreSQL real.
 *  - ligada de fábrica: nome todo em CAPS vira escrita padrão, siglas ficam (VRF, LTDA→Ltda); texto misto fica (QA-29);
 *  - a empresa que desliga grava o texto como veio (só apara espaços), e uma não vaza para a outra, nem em paralelo;
 *  - o interruptor é das Preferências (PUT /api/configuracoes); a coluna nasce ligada;
 *  - o que já está gravado não muda: editar outro campo não reescreve o nome.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/corrigir-digitacao-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_corrigir_dig_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

// Sessão por chamada (as duas empresas gravam em paralelo): cada chamada roda no seu contexto e a rota lê a sessão dele
const sessao = vi.hoisted(() => ({ porEmpresa: new Map<string, unknown>(), ctx: null as null | { run: <T>(v: string, f: () => T) => T; getStore: () => string | undefined } }));
vi.mock("@/lib/auth", async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  sessao.ctx = new AsyncLocalStorage<string>();
  return { auth: vi.fn(async () => sessao.porEmpresa.get(sessao.ctx!.getStore() ?? "")) };
});
const usuario = (empresaId: string) => ({ user: { id: `u-${empresaId}`, name: "Ana", email: `ana@${empresaId}.com`, empresaId, role: "ADMIN", permissoes: permissoesTotais() } });

async function chamar(empresaId: string, rota: string, metodo: string, params: Record<string, string> = {}, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await sessao.ctx!.run(empresaId, () => mod[metodo](req, { params: Promise.resolve(params) }));
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}

describe.skipIf(!URL_PG)("Correção da digitação no servidor (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["cadastros/[entidade]", "cadastros/[entidade]/[id]", "clientes/[id]/contatos", "equipes", "configuracoes"]
      .map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e1@x.com" },
      { id: "e2", nome: "Caixa Alta", cnpj: "98.765.432/0001-10", email: "e2@x.com" },
    ] });
    await prisma.configuracao.create({ data: { empresaId: "e1" } });
    await prisma.configuracao.create({ data: { empresaId: "e2", corrigirDigitacao: false } });
    for (const e of ["e1", "e2"]) {
      sessao.porEmpresa.set(e, usuario(e));
      await prisma.usuario.create({ data: { id: `u-${e}`, empresaId: e, nome: "Ana", email: `ana@${e}.com`, senha: "x", role: "ADMIN" } });
      await prisma.cliente.create({ data: { id: `c-${e}`, empresaId: e, tipoPessoa: "JURIDICA", nome: "Hospital Central", cpfCnpj: `cnpj-${e}` } });
    }
  }, 120_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("a coluna nasce ligada (padrão de fábrica)", async () => {
    await prisma.empresa.create({ data: { id: "e3", nome: "Nova", cnpj: "11.111.111/0001-11", email: "e3@x.com" } });
    const c = await prisma.configuracao.create({ data: { empresaId: "e3" } });
    expect(c.corrigirDigitacao).toBe(true);
  });

  it("ligada: nome em CAPS vira escrita padrão com as siglas no lugar; desligada: fica como veio (só apara)", async () => {
    const r1 = await chamar("e1", "cadastros/[entidade]", "POST", { entidade: "fornecedores" }, { nome: "  FRIGELAR  VRF DISTRIBUIDORA LTDA " });
    expect(r1.status).toBe(201);
    expect(r1.json.nome).toBe("Frigelar VRF Distribuidora Ltda");
    const r2 = await chamar("e2", "cadastros/[entidade]", "POST", { entidade: "fornecedores" }, { nome: "  FRIGELAR  VRF DISTRIBUIDORA LTDA " });
    expect(r2.status).toBe(201);
    expect(r2.json.nome).toBe("FRIGELAR VRF DISTRIBUIDORA LTDA");
  });

  it("QA-29: o contato \"Júlia Compras QA\" é gravado como digitado; todo minúsculo ganha as iniciais", async () => {
    const a = await chamar("e1", "clientes/[id]/contatos", "POST", { id: "c-e1" }, { nome: "Júlia Compras QA", email: "julia@x.com" });
    expect(a.status).toBe(201);
    expect(a.json.nome).toBe("Júlia Compras QA");
    const b = await chamar("e1", "clientes/[id]/contatos", "POST", { id: "c-e1" }, { nome: "marcos de oliveira", cargo: "GERENTE de COMPRAS", email: "marcos@x.com" });
    expect(b.status).toBe(201);
    expect([b.json.nome, b.json.cargo]).toEqual(["Marcos de Oliveira", "Gerente de Compras"]);
  });

  it("duas empresas gravando ao mesmo tempo: a regra de uma não vaza para a outra", async () => {
    const pedidos = Array.from({ length: 6 }, (_, i) => (i % 2 === 0 ? "e1" : "e2"));
    // As seis entram juntas, alternando as empresas; a correção é lida por requisição
    const res = await Promise.all(pedidos.map((e, i) => chamar(e, "equipes", "POST", {}, { nome: `EQUIPE NORTE ${i}` })));
    res.forEach((r, i) => {
      expect(r.status).toBe(201);
      expect(r.json.nome).toBe(pedidos[i] === "e1" ? `Equipe Norte ${i}` : `EQUIPE NORTE ${i}`);
    });
  });

  it("o interruptor é das Preferências: desligar e religar vale na próxima gravação", async () => {
    expect((await chamar("e1", "configuracoes", "PUT", {}, { corrigirDigitacao: false })).status).toBe(200);
    expect((await prisma.configuracao.findUnique({ where: { empresaId: "e1" } })).corrigirDigitacao).toBe(false);
    const off = await chamar("e1", "cadastros/[entidade]", "POST", { entidade: "fornecedores" }, { nome: "ACME REFRIGERAÇÃO" });
    expect(off.json.nome).toBe("ACME REFRIGERAÇÃO");
    expect((await chamar("e1", "configuracoes", "PUT", {}, { corrigirDigitacao: true })).status).toBe(200);
    const on = await chamar("e1", "cadastros/[entidade]", "POST", { entidade: "fornecedores" }, { nome: "POLAR REFRIGERAÇÃO" });
    expect(on.json.nome).toBe("Polar Refrigeração");
  });

  it("dado já gravado não muda: editar outro campo não reescreve o nome", async () => {
    const f = await prisma.fornecedor.create({ data: { empresaId: "e1", nome: "GELO FORTE COMÉRCIO" } });
    const r = await chamar("e1", "cadastros/[entidade]/[id]", "PATCH", { entidade: "fornecedores", id: f.id }, { telefone: "(62) 3333-4444" });
    expect(r.status).toBe(200);
    expect((await prisma.fornecedor.findUnique({ where: { id: f.id } })).nome).toBe("GELO FORTE COMÉRCIO");
  });
});
