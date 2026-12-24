/**
 * Sem correção de maiúsculas e minúsculas (anotação 07/12, Configurações › Empresa), no SERVIDOR, com as rotas reais e o
 * Prisma real num PostgreSQL real.
 *  - o texto é gravado como foi digitado (só apara espaços): "joão DA silva" fica "joão DA silva", em toda empresa,
 *    tanto faz o valor que sobrou na coluna antiga `corrigir_digitacao`;
 *  - o e-mail continua em minúsculas;
 *  - Configurações não devolve nem grava o campo antigo, e não recusa a tela aberta antes da atualização que ainda o manda.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/sem-correcao-digitacao-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_sem_correcao_dig_${process.pid}`;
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

describe.skipIf(!URL_PG)("Sem correção de maiúsculas e minúsculas no servidor (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["clientes", "cadastros/[entidade]", "cadastros/[entidade]/[id]", "clientes/[id]/contatos", "equipes", "configuracoes"]
      .map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total", cnpj: "12.345.678/0001-90", email: "e1@x.com" },
      { id: "e2", nome: "Caixa Alta", cnpj: "98.765.432/0001-10", email: "e2@x.com" },
    ] });
    // A coluna antiga fica no banco: uma empresa com ela ligada (o padrão de antes), outra desligada; nenhuma corrige
    await prisma.configuracao.create({ data: { empresaId: "e1", corrigirDigitacao: true } });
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

  it("cliente \"joão DA silva\" é gravado como digitado (só apara espaços); o e-mail continua em minúsculas", async () => {
    const r = await chamar("e1", "clientes", "POST", {}, { tipoPessoa: "FISICA", nome: "  joão  DA silva ", cpfCnpj: "529.982.247-25", email: "JOAO@X.COM" });
    expect(r.status).toBe(201);
    expect(await prisma.cliente.findUnique({ where: { id: r.json.id }, select: { nome: true, email: true } }))
      .toEqual({ nome: "joão DA silva", email: "joao@x.com" });
  });

  it("contato, fornecedor e equipe: nem o texto todo em maiúsculas nem o todo em minúsculas muda", async () => {
    const contato = await chamar("e1", "clientes/[id]/contatos", "POST", { id: "c-e1" }, { nome: "marcos de oliveira", cargo: "GERENTE de COMPRAS", email: "marcos@x.com" });
    expect(contato.status).toBe(201);
    expect([contato.json.nome, contato.json.cargo]).toEqual(["marcos de oliveira", "GERENTE de COMPRAS"]);
    const forn = await chamar("e1", "cadastros/[entidade]", "POST", { entidade: "fornecedores" }, { nome: "  FRIGELAR  VRF DISTRIBUIDORA LTDA " });
    expect(forn.status).toBe(201);
    expect(forn.json.nome).toBe("FRIGELAR VRF DISTRIBUIDORA LTDA");
    const res = await Promise.all(["e1", "e2"].map((e) => chamar(e, "equipes", "POST", {}, { nome: `EQUIPE norte ${e}` })));
    expect(res.map((r) => [r.status, r.json.nome])).toEqual([[201, "EQUIPE norte e1"], [201, "EQUIPE norte e2"]]);
  });

  it("Configurações: não devolve o campo antigo, aceita a tela velha que ainda o manda e não o grava", async () => {
    const lido = (await chamar("e1", "configuracoes", "GET")).json;
    expect("corrigirDigitacao" in lido).toBe(false);
    const r = await chamar("e1", "configuracoes", "PUT", {}, { ...lido, corrigirDigitacao: false, osExigirPrestacaoMaterial: true });
    expect(r.status).toBe(200);
    expect("corrigirDigitacao" in r.json).toBe(false);
    expect(await prisma.configuracao.findUnique({ where: { empresaId: "e1" }, select: { corrigirDigitacao: true, osExigirPrestacaoMaterial: true } }))
      .toEqual({ corrigirDigitacao: true, osExigirPrestacaoMaterial: true }); // o vizinho grava; o antigo fica como estava
  });

  it("dado já gravado não muda: editar outro campo não reescreve o nome", async () => {
    const f = await prisma.fornecedor.create({ data: { empresaId: "e1", nome: "GELO FORTE COMÉRCIO" } });
    const r = await chamar("e1", "cadastros/[entidade]/[id]", "PATCH", { entidade: "fornecedores", id: f.id }, { telefone: "(62) 3333-4444" });
    expect(r.status).toBe(200);
    expect((await prisma.fornecedor.findUnique({ where: { id: f.id } })).nome).toBe("GELO FORTE COMÉRCIO");
  });
});
