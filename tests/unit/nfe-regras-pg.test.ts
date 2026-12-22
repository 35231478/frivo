/**
 * NF-e de produto (PR1) — naturezas de operação, regras fiscais e os dados fiscais do produto, com o Prisma real num
 * PostgreSQL real, pelas rotas de verdade (/api/cadastros e /api/fiscal/nfe-regra). Prova:
 *  - as naturezas padrão nascem na 1ª leitura, uma vez por empresa (quem mexeu não recebe de novo);
 *  - PERMISSÃO: gravar natureza, regra e dado fiscal do produto exige Financeiro › Fiscal; ler, basta estar logado;
 *  - ISOLAMENTO: a regra não aponta para natureza nem produto de outra empresa; a conferência não acha o produto de
 *    outra empresa;
 *  - as travas da regra: produto e NCM juntos não; CSOSN 101 pede a alíquota do crédito; fora do 101 ela some;
 *  - a conferência devolve a regra que vale e o CFOP pelo destino, ou o motivo com onde corrigir;
 *  - natureza com nome repetido = 409; inativar mostra as regras que usam; regra se exclui.
 *
 *   PG_TESTE_URL="postgresql://frivo:frivo@localhost:5432/postgres" npx vitest run tests/unit/nfe-regras-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nfe_regras_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

/** "fiscal": Financeiro › Fiscal; "config": cuida dos cadastros, mas sem o Fiscal */
const logar = (id: string, empresaId: string, quem: "tudo" | "config" = "tudo") => {
  sessao.atual = { user: {
    id, name: id, email: `${id}@x.com`, empresaId, role: quem === "tudo" ? "ADMIN" : "OPERADOR", tecnicoId: null,
    permissoes: quem === "tudo" ? permissoesTotais() : montarPermissoes({ configuracoes: ["visualizar", "gerenciar"], financeiro: ["visualizar"] }),
  } };
};

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("NF-e de produto: naturezas e regras fiscais (PostgreSQL real)", () => {
  let prisma: any;
  let colecao: typeof import("@/app/api/cadastros/[entidade]/route");
  let item: typeof import("@/app/api/cadastros/[entidade]/[id]/route");
  let excluir: typeof import("@/app/api/cadastros/[entidade]/[id]/excluir/route");
  let impacto: typeof import("@/app/api/cadastros/[entidade]/[id]/impacto/route");
  let conferir: typeof import("@/app/api/fiscal/nfe-regra/route");
  const ctx = (entidade: string, id?: string) => ({ params: Promise.resolve<Record<string, string>>(id ? { entidade, id } : { entidade }) });
  const req = (url: string, method = "GET", corpo?: unknown) =>
    new NextRequest(`http://localhost${url}`, { method, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const criar = async (entidade: string, corpo: unknown) => {
    const r = await colecao.POST(req(`/api/cadastros/${entidade}`, "POST", corpo), ctx(entidade));
    return { status: r.status, corpo: await r.json() };
  };
  const editar = async (entidade: string, id: string, corpo: unknown) => {
    const r = await item.PATCH(req(`/api/cadastros/${entidade}/${id}`, "PATCH", corpo), ctx(entidade, id));
    return { status: r.status, corpo: await r.json() };
  };
  const listar = async (entidade: string) => (await (await colecao.GET(req(`/api/cadastros/${entidade}?ativo=todos`), ctx(entidade))).json()) as any[];
  const conferirRegra = async (produtoId: string, naturezaId: string, destino = "dentro") => {
    const r = await conferir.GET(new Request(`http://localhost/api/fiscal/nfe-regra?produtoId=${produtoId}&naturezaId=${naturezaId}&destino=${destino}`));
    return { status: r.status, corpo: await r.json() };
  };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    colecao = await import("@/app/api/cadastros/[entidade]/route");
    item = await import("@/app/api/cadastros/[entidade]/[id]/route");
    excluir = await import("@/app/api/cadastros/[entidade]/[id]/excluir/route");
    impacto = await import("@/app/api/cadastros/[entidade]/[id]/impacto/route");
    conferir = await import("@/app/api/fiscal/nfe-regra/route");

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Total (fictícia)", cnpj: "12345678000190", email: "e@x.com" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98765432000110", email: "o@x.com" },
    ] });
    await prisma.configuracao.createMany({ data: [{ empresaId: "e1" }, { empresaId: "e2" }] });
    await prisma.produto.createMany({ data: [
      { id: "pSplit", empresaId: "e1", codigo: 1, nome: "Split 12.000 BTU/h (fictício)", unidade: "un", ncm: "84151011" },
      { id: "pCap", empresaId: "e1", codigo: 2, nome: "Capacitor 35 µF (fictício)", unidade: "un" },
      { id: "pOutra", empresaId: "e2", codigo: 1, nome: "Split da outra (fictício)", unidade: "un", ncm: "84151011" },
    ] });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("as naturezas padrão nascem na 1ª leitura, uma vez por empresa; quem só cuida dos cadastros lê", async () => {
    logar("uConfig", "e1", "config");
    const lista = await listar("naturezas-operacao");
    expect(lista.map((n) => n.nome)).toEqual([
      "Venda a contribuinte", "Venda a não contribuinte", "Venda a órgão público", "Remessa para conserto", "Remessa em garantia", "Devolução de compra",
    ]);
    await listar("naturezas-operacao");
    expect(await prisma.naturezaOperacao.count({ where: { empresaId: "e1" } })).toBe(6);
    // a empresa que apagou (inativou) tudo não recebe de novo: só a que não tem nenhuma
    await prisma.naturezaOperacao.updateMany({ where: { empresaId: "e1" }, data: { ativo: false } });
    await listar("naturezas-operacao");
    expect(await prisma.naturezaOperacao.count({ where: { empresaId: "e1" } })).toBe(6);
    await prisma.naturezaOperacao.updateMany({ where: { empresaId: "e1" }, data: { ativo: true } });
    expect(await prisma.naturezaOperacao.count({ where: { empresaId: "e2" } })).toBe(0);
  });

  it("PERMISSÃO: sem Financeiro › Fiscal não grava natureza, regra nem o NCM do produto", async () => {
    logar("uConfig", "e1", "config");
    expect((await criar("naturezas-operacao", { nome: "Venda de sucata", tipo: "VENDA", cfopDentroEstado: "5102", cfopForaEstado: "6102" })).status).toBe(403);
    expect((await criar("regras-fiscais", { nome: "Geral" })).status).toBe(403);
    const r = await editar("produtos", "pCap", { ncm: "8532.25.90" });
    expect(r.status).toBe(403);
    expect(r.corpo.erro).toMatch(/NCM/);
    // o resto do produto continua editável por quem cuida dos cadastros
    expect((await editar("produtos", "pCap", { localEstoque: "Prateleira B3" })).status).toBe(200);
  });

  it("com o Fiscal, o produto grava os dados fiscais normalizados e recusa o EAN errado", async () => {
    logar("uAna", "e1");
    const r = await editar("produtos", "pCap", { ncm: "8532.25.90", origemMercadoria: "0", unidadeTributavel: "un", gtin: "7891234567895" });
    expect(r.status).toBe(200);
    expect(await prisma.produto.findUnique({ where: { id: "pCap" }, select: { ncm: true, origemMercadoria: true, unidadeTributavel: true, gtin: true } }))
      .toEqual({ ncm: "85322590", origemMercadoria: "0", unidadeTributavel: "UN", gtin: "7891234567895" });
    const errado = await editar("produtos", "pCap", { gtin: "7891234567890" });
    expect(errado.status).toBe(400);
    expect(errado.corpo.campos?.gtin).toMatch(/EAN inválido/);
  });

  it("natureza: nome repetido = 409 (sem diferenciar maiúsculas); a nova entra na lista", async () => {
    logar("uAna", "e1");
    const dup = await criar("naturezas-operacao", { nome: "venda a CONTRIBUINTE", tipo: "VENDA", cfopDentroEstado: "5102", cfopForaEstado: "6102" });
    expect(dup.status).toBe(409);
    expect(dup.corpo.campos?.nome).toMatch(/Já existe/);
    const nova = await criar("naturezas-operacao", { nome: "Venda com ST", tipo: "VENDA", destinatario: "CONTRIBUINTE", cfopDentroEstado: "5405", cfopForaEstado: "6404" });
    expect(nova.status).toBe(201);
  });

  it("ISOLAMENTO e travas da regra: natureza e produto só da empresa; produto ou NCM; CSOSN 101 com alíquota", async () => {
    logar("uBeto", "e2");
    await listar("naturezas-operacao");
    const daOutra = await prisma.naturezaOperacao.findFirst({ where: { empresaId: "e2" } });
    logar("uAna", "e1");
    expect((await criar("regras-fiscais", { nome: "X", naturezaId: daOutra.id })).status).toBe(400);
    expect((await criar("regras-fiscais", { nome: "X", produtoId: "pOutra" })).status).toBe(400);
    const juntos = await criar("regras-fiscais", { nome: "X", produtoId: "pSplit", ncm: "8415" });
    expect(juntos.status).toBe(400);
    expect(juntos.corpo.erro).toMatch(/produto ou um NCM/);
    const semCredito = await criar("regras-fiscais", { nome: "X", ncm: "8415", csosn: "101" });
    expect(semCredito.status).toBe(400);
    expect(semCredito.corpo.campos?.aliquotaCreditoSn).toBeTruthy();
    expect(await prisma.regraFiscalProduto.count()).toBe(0);
  });

  it("a conferência: a regra que vale, o CFOP pelo destino e o motivo com onde corrigir", async () => {
    logar("uAna", "e1");
    const nao = await prisma.naturezaOperacao.findFirst({ where: { empresaId: "e1", nome: "Venda a não contribuinte" } });
    const ar = await criar("regras-fiscais", { nome: "Ar-condicionado", ncm: "8415", csosn: "101", aliquotaCreditoSn: "1,25" });
    expect(ar.status).toBe(201);
    expect(ar.corpo.natureza).toBeNull();
    const fora = await conferirRegra("pSplit", nao.id, "fora");
    expect(fora.status).toBe(200);
    expect(fora.corpo.tributacao).toMatchObject({ cfop: "6108", csosn: "101", aliquotaCreditoSn: 1.25, regra: { nome: "Ar-condicionado" } });
    expect((await conferirRegra("pSplit", nao.id, "dentro")).corpo.tributacao.cfop).toBe("5102");
    // o capacitor tem NCM, mas nenhuma regra serve
    const semRegra = await conferirRegra("pCap", nao.id);
    expect(semRegra.status).toBe(422);
    expect(semRegra.corpo).toMatchObject({ corrigir: "regra" });
    // o produto de outra empresa não existe aqui
    expect((await conferirRegra("pOutra", nao.id)).status).toBe(404);
    // a regra do produto, com prioridade, ganha da do NCM
    const doSplit = await criar("regras-fiscais", { nome: "Split em promoção", produtoId: "pSplit", csosn: "102", prioridade: 1 });
    expect(doSplit.status).toBe(201);
    expect((await conferirRegra("pSplit", nao.id)).corpo.tributacao.regra.nome).toBe("Split em promoção");
    // sair do 101 tira a alíquota do crédito
    const r = await editar("regras-fiscais", ar.corpo.id, { csosn: "102" });
    expect(r.status).toBe(200);
    expect((await prisma.regraFiscalProduto.findUnique({ where: { id: ar.corpo.id } })).aliquotaCreditoSn).toBeNull();
  });

  it("inativar a natureza mostra as regras que usam; a regra se exclui; sem login = 401", async () => {
    logar("uAna", "e1");
    const venda = await prisma.naturezaOperacao.findFirst({ where: { empresaId: "e1", nome: "Venda a contribuinte" } });
    const so = await criar("regras-fiscais", { nome: "Só na venda", naturezaId: venda.id, ncm: "85" });
    expect(so.status).toBe(201);
    const imp = await (await impacto.GET(req(`/api/cadastros/naturezas-operacao/${venda.id}/impacto`), ctx("naturezas-operacao", venda.id))).json();
    expect(JSON.stringify(imp)).toMatch(/1 regra fiscal ativa/);
    const ex = await excluir.POST(req(`/api/cadastros/regras-fiscais/${so.corpo.id}/excluir`, "POST"), ctx("regras-fiscais", so.corpo.id));
    expect(ex.status).toBe(200);
    expect(await prisma.regraFiscalProduto.count({ where: { id: so.corpo.id } })).toBe(0);
    sessao.atual = null;
    expect((await conferirRegra("pSplit", venda.id)).status).toBe(401);
  });
});
