/**
 * Frente F, item 3 — COTAÇÃO DE COMPRA e PEDIDO RECORRENTE com o Prisma real num PostgreSQL real.
 *
 * Cotação: pedir a fornecedores ativos da empresa (o pedido vai a "Em cotação"), responder pelo link público (só a
 * cotação daquele token) ou digitada pelo comprador, comparar, escolher (o pedido fica com o fornecedor e os preços,
 * as outras ficam descartadas), travas de pedido encerrado e de permissão, multiempresa.
 * Recorrente: criar/editar com validação da empresa, pausar/retomar, gerar agora (sem mexer na data), o cron do dia
 * (gera uma vez, avança a data para depois de hoje, respeita o fim, a pausa e o módulo desligado), CRON_SECRET.
 *   PG_TESTE_URL=... npx vitest run tests/unit/compras-cotacao-recorrente-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { PRESETS, montarPermissoes, permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { chaveDiaBR } from "@/lib/fuso";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_cot_rec_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const como = (permissoes: Permissoes, id = "uAdm", empresaId = "e1", role = "OPERADOR") => {
  sessao.atual = { user: { id, name: id, email: `${id}@ficticio.test`, empresaId, role, permissoes } };
};
const gestor = () => como(permissoesTotais());

async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}, headers: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json", ...headers }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const hoje = chaveDiaBR(new Date());
const diaMais = (n: number) => { const d = new Date(`${hoje}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

describe.skipIf(!URL_PG)("Cotação de compra e pedido recorrente (PostgreSQL real)", () => {
  let prisma: any;
  const eventos = async (pedidoId: string) => (await prisma.pedidoCompraEvento.findMany({ where: { pedidoId }, orderBy: [{ criadoEm: "asc" }, { id: "asc" }] })).map((e: any) => e.tipo);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Refrigeração Teste (fictícia)", nomeFantasia: "Clima Teste", cnpj: "45.723.174/0001-10", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "11.222.333/0001-81", email: "e2@ficticio.test" },
    ] });
    await prisma.perfilAcesso.create({ data: { id: "pfComp", empresaId: "e1", nome: "Compras", permissoes: montarPermissoes({ compras: ["visualizar", "gerenciar"] }) } });
    await prisma.usuario.createMany({ data: [
      { id: "uAdm", empresaId: "e1", nome: "Ana", email: "uAdm@ficticio.test", senha: "x", role: "ADMIN" },
      { id: "uComp", empresaId: "e1", nome: "Paulo", email: "uComp@ficticio.test", senha: "x", perfilAcessoId: "pfComp" },
      { id: "uTec", empresaId: "e1", nome: "Téo", email: "uTec@ficticio.test", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Bia", email: "uB@ficticio.test", senha: "x", role: "ADMIN" },
    ] });
    await prisma.fornecedor.createMany({ data: [
      { id: "fA", empresaId: "e1", nome: "Frio Sul (fictício)", telefone: "11999990000" },
      { id: "fB", empresaId: "e1", nome: "Gelo Norte (fictício)", email: "b@ficticio.test" },
      { id: "fC", empresaId: "e1", nome: "Terceiro (fictício)" },
      { id: "fInativo", empresaId: "e1", nome: "Inativo (fictício)", ativo: false },
      { id: "fE2", empresaId: "e2", nome: "Da outra (fictício)" },
    ] });
    await prisma.produto.createMany({ data: [
      { id: "pGas", empresaId: "e1", codigo: 1, nome: "Gás R410A (fictício)", unidade: "kg" },
      { id: "pFiltro", empresaId: "e1", codigo: 2, nome: "Filtro (fictício)", unidade: "un" },
      { id: "pE2", empresaId: "e2", codigo: 1, nome: "Da outra (fictício)", unidade: "un" },
    ] });
    await prisma.pedidoCompraInterno.create({ data: {
      id: "pc1", empresaId: "e1", numero: "PCI-2027-0001", solicitanteId: "uAdm", compradorId: "uComp", status: "SOLICITADO",
      itens: { create: [
        { id: "it1", produtoId: "pGas", descricao: "Gás R410A", quantidade: 2, unidade: "kg", valorEstimado: 60 },
        { id: "it2", produtoId: "pFiltro", descricao: "Filtro", quantidade: 3, unidade: "un" },
      ] },
    } });
    await prisma.pedidoCompraInterno.create({ data: { id: "pcCanc", empresaId: "e1", numero: "PCI-2027-0002", solicitanteId: "uAdm", status: "CANCELADO", itens: { create: [{ descricao: "X", quantidade: 1 }] } } });
    await Promise.all(["pedidos-compra/[id]/cotacoes", "pedidos-compra/[id]/cotacoes/[cotacaoId]/[acao]", "publico/cotacoes/[token]", "compras/recorrentes", "compras/recorrentes/[id]", "compras/recorrentes/[id]/[acao]", "cron/compras-recorrentes"]
      .map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
  });

  afterAll(async () => {
    if (!prisma) return;
    await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma.$disconnect();
  });

  /* ═════════ Cotação ═════════ */

  it("permissão: técnico sem Compras não pede; fornecedor inativo ou de outra empresa: 400; pedido cancelado: 409", async () => {
    como(PRESETS.TECNICO, "uTec");
    expect((await chamar("pedidos-compra/[id]/cotacoes", "POST", { fornecedorIds: ["fA"] }, { id: "pc1" })).status).toBe(403);
    gestor();
    expect((await chamar("pedidos-compra/[id]/cotacoes", "POST", { fornecedorIds: ["fInativo"] }, { id: "pc1" })).status).toBe(400);
    expect((await chamar("pedidos-compra/[id]/cotacoes", "POST", { fornecedorIds: ["fE2"] }, { id: "pc1" })).status).toBe(400);
    expect((await chamar("pedidos-compra/[id]/cotacoes", "POST", { fornecedorIds: ["fA"] }, { id: "pcCanc" })).status).toBe(409);
    como(permissoesTotais(), "uB", "e2", "ADMIN");
    expect((await chamar("pedidos-compra/[id]/cotacoes", "GET", undefined, { id: "pc1" })).status).toBe(404);
    expect(await prisma.cotacaoCompra.count()).toBe(0);
  });

  it("o comprador designado pede a três fornecedores: uma linha por item, o pedido vai a Em cotação; repetir não duplica", async () => {
    como(montarPermissoes({ compras: ["visualizar"] }), "uComp");
    const r = await chamar("pedidos-compra/[id]/cotacoes", "POST", { fornecedorIds: ["fA", "fB", "fC"] }, { id: "pc1" });
    expect(r.status).toBe(201);
    expect(r.json).toEqual({ criadas: 3, jaTinham: 0 });
    expect(await prisma.cotacaoCompraPreco.count()).toBe(6);
    expect((await prisma.pedidoCompraInterno.findUnique({ where: { id: "pc1" } })).status).toBe("COTANDO");
    expect(await eventos("pc1")).toEqual(["COTACAO_PEDIDA", "STATUS"]);
    const deNovo = await chamar("pedidos-compra/[id]/cotacoes", "POST", { fornecedorIds: ["fA"] }, { id: "pc1" });
    expect(deNovo.json).toEqual({ criadas: 0, jaTinham: 1 });
    expect(await prisma.cotacaoCompra.count()).toBe(3);
  });

  it("o fornecedor responde pelo link; o link não vê nem grava o item de outro pedido; token desconhecido: 404", async () => {
    const cA = await prisma.cotacaoCompra.findFirst({ where: { fornecedorId: "fA" } });
    sessao.atual = null;
    const r = await chamar("publico/cotacoes/[token]", "POST", {
      precos: [{ pedidoItemId: "it1", valorUnitario: "55,00", disponivel: true }, { pedidoItemId: "it2", valorUnitario: 8, disponivel: true }],
      prazoEntregaDias: 3, frete: 20, condicaoPagamento: "28 dias", respondente: "Carlos",
    }, { token: cA.tokenPublico });
    expect(r.status).toBe(200);
    const c = await prisma.cotacaoCompra.findUnique({ where: { id: cA.id }, include: { precos: true } });
    expect(c.situacao).toBe("RESPONDIDA");
    expect(c.respondidaPorId).toBeNull();
    expect(Number(c.frete)).toBe(20);
    expect(c.precos.map((p: any) => Number(p.valorUnitario)).sort((a: number, b: number) => a - b)).toEqual([8, 55]);
    expect((await chamar("publico/cotacoes/[token]", "POST", { precos: [{ pedidoItemId: "outro", valorUnitario: 1, disponivel: true }] }, { token: cA.tokenPublico })).status).toBe(400);
    expect((await chamar("publico/cotacoes/[token]", "POST", { precos: [{ pedidoItemId: "it1", valorUnitario: 1, disponivel: true }] }, { token: "00000000-0000-0000-0000-000000000000" })).status).toBe(404);
    expect((await eventos("pc1")).at(-1)).toBe("COTACAO_RESPONDIDA");
  });

  it("o comprador digita a resposta de B (sem o filtro); C é descartado; a comparação marca o menor preço e o menor total", async () => {
    gestor();
    const cB = await prisma.cotacaoCompra.findFirst({ where: { fornecedorId: "fB" } });
    const cC = await prisma.cotacaoCompra.findFirst({ where: { fornecedorId: "fC" } });
    const r = await chamar("pedidos-compra/[id]/cotacoes/[cotacaoId]/[acao]", "POST", { precos: [{ pedidoItemId: "it1", valorUnitario: 50, disponivel: true }, { pedidoItemId: "it2", valorUnitario: null, disponivel: false }] }, { id: "pc1", cotacaoId: cB.id, acao: "resposta" });
    expect(r.status).toBe(200);
    expect((await prisma.cotacaoCompra.findUnique({ where: { id: cB.id } })).respondidaPorId).toBe("uAdm");
    expect((await chamar("pedidos-compra/[id]/cotacoes/[cotacaoId]/[acao]", "POST", {}, { id: "pc1", cotacaoId: cC.id, acao: "descartar" })).status).toBe(200);
    const g = await chamar("pedidos-compra/[id]/cotacoes", "GET", undefined, { id: "pc1" });
    expect(g.status).toBe(200);
    const A = g.json.cotacoes.find((c: any) => c.fornecedor.id === "fA");
    const B = g.json.cotacoes.find((c: any) => c.fornecedor.id === "fB");
    expect(A).toMatchObject({ total: 154, cobertos: 2, completa: true, digitada: false });
    expect(B).toMatchObject({ total: 100, cobertos: 1, completa: false, digitada: true });
    expect(g.json.menorPorItem).toEqual({ it1: [B.id], it2: [A.id] });
    expect(g.json.melhor).toBe(A.id);
    expect(g.json.podeCotar).toBe(true);
  });

  it("só escolhe a respondida; escolher A: pedido com o fornecedor e os preços; B descartada; o link fica fechado", async () => {
    gestor();
    const cA = await prisma.cotacaoCompra.findFirst({ where: { fornecedorId: "fA" } });
    const cC = await prisma.cotacaoCompra.findFirst({ where: { fornecedorId: "fC" } });
    expect((await chamar("pedidos-compra/[id]/cotacoes/[cotacaoId]/[acao]", "POST", {}, { id: "pc1", cotacaoId: cC.id, acao: "escolher" })).status).toBe(409);
    const r = await chamar("pedidos-compra/[id]/cotacoes/[cotacaoId]/[acao]", "POST", {}, { id: "pc1", cotacaoId: cA.id, acao: "escolher" });
    expect(r.status).toBe(200);
    expect(r.json.total).toBe(154);
    const pc = await prisma.pedidoCompraInterno.findUnique({ where: { id: "pc1" }, include: { itens: { orderBy: { id: "asc" } } } });
    expect(pc.fornecedorId).toBe("fA");
    expect(pc.itens.map((i: any) => Number(i.valorEstimado))).toEqual([55, 8]);
    const sit = Object.fromEntries((await prisma.cotacaoCompra.findMany({ include: { fornecedor: true } })).map((c: any) => [c.fornecedorId, c.situacao]));
    expect(sit).toEqual({ fA: "ESCOLHIDA", fB: "DESCARTADA", fC: "DESCARTADA" });
    expect((await eventos("pc1")).at(-1)).toBe("COTACAO_ESCOLHIDA");
    sessao.atual = null;
    expect((await chamar("publico/cotacoes/[token]", "POST", { precos: [{ pedidoItemId: "it1", valorUnitario: 1, disponivel: true }] }, { token: cA.tokenPublico })).status).toBe(409);
    gestor();
    expect((await chamar("pedidos-compra/[id]/cotacoes/[cotacaoId]/[acao]", "POST", {}, { id: "pc1", cotacaoId: cA.id, acao: "descartar" })).status).toBe(409);
  });

  it("a página pública mostra só a cotação do token (nada de preço de outro fornecedor)", async () => {
    const { cotacaoPublica } = await import("@/lib/compras/cotacao-server");
    const cB = await prisma.cotacaoCompra.findFirst({ where: { fornecedorId: "fB" } });
    const d = await cotacaoPublica(cB.tokenPublico);
    expect(d!.cotacao.fornecedor.id).toBe("fB");
    expect(JSON.stringify(d)).not.toContain("fA");
    expect(d!.itens.map((i) => i.id)).toEqual(["it1", "it2"]);
    expect(d!.empresa.nomeFantasia).toBe("Clima Teste");
  });

  /* ═════════ Recorrente ═════════ */

  const regra = (extra: Record<string, unknown> = {}) => ({
    nome: "Gás do mês", frequencia: "MENSAL", intervalo: 1, proximaEm: hoje, fornecedorId: "fA", compradorId: "uComp",
    itens: [{ produtoId: "pGas", descricao: "Gás R410A", quantidade: 5, unidade: "kg", valorEstimado: 55 }, { descricao: "Fita (digitada)", quantidade: "2", unidade: "un" }],
    ...extra,
  });

  it("criar: Compras › Gerenciar; produto ou fornecedor de outra empresa: 400; comprador sem Compras: 400", async () => {
    como(montarPermissoes({ compras: ["visualizar"] }), "uTec");
    expect((await chamar("compras/recorrentes", "POST", regra())).status).toBe(403);
    expect((await chamar("compras/recorrentes", "GET")).status).toBe(200);
    gestor();
    expect((await chamar("compras/recorrentes", "POST", regra({ fornecedorId: "fE2" }))).status).toBe(400);
    expect((await chamar("compras/recorrentes", "POST", regra({ itens: [{ produtoId: "pE2", descricao: "x", quantidade: 1 }] }))).status).toBe(400);
    expect((await chamar("compras/recorrentes", "POST", regra({ compradorId: "uTec" }))).status).toBe(400);
    const r = await chamar("compras/recorrentes", "POST", regra());
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ nome: "Gás do mês", proximaEm: hoje, ativo: true, pedidos: 0 });
    expect(r.json.itens).toHaveLength(2);
  });

  it("gerar agora: pedido Solicitado com os itens, o fornecedor e o histórico; a próxima data não muda", async () => {
    gestor();
    const r0 = await prisma.pedidoCompraRecorrencia.findFirst();
    const r = await chamar("compras/recorrentes/[id]/[acao]", "POST", undefined, { id: r0.id, acao: "gerar" });
    expect(r.status).toBe(201);
    const pc = await prisma.pedidoCompraInterno.findUnique({ where: { id: r.json.id }, include: { itens: true } });
    expect(pc).toMatchObject({ status: "SOLICITADO", fornecedorId: "fA", compradorId: "uComp", recorrenciaId: r0.id, solicitanteId: "uAdm", motivo: "Pedido recorrente: Gás do mês" });
    expect(pc.itens.map((i: any) => i.descricao).sort()).toEqual(["Fita (digitada)", "Gás R410A"]);
    expect(await eventos(pc.id)).toEqual(["CRIADO"]);
    const depois = await prisma.pedidoCompraRecorrencia.findUnique({ where: { id: r0.id } });
    expect(depois.proximaEm.toISOString().slice(0, 10)).toBe(hoje);
    expect(depois.ultimaGeradaEm).not.toBeNull();
  });

  it("o cron: sem segredo 401; gera a que vence (uma vez só, mesmo rodando de novo), pula a pausada, a futura e a vencida pelo fim", async () => {
    gestor();
    const pausada = await chamar("compras/recorrentes", "POST", regra({ nome: "Pausada" }));
    await chamar("compras/recorrentes/[id]/[acao]", "POST", undefined, { id: pausada.json.id, acao: "pausar" });
    await chamar("compras/recorrentes", "POST", regra({ nome: "Futura", proximaEm: diaMais(3) }));
    await prisma.pedidoCompraRecorrencia.create({ data: { empresaId: "e1", nome: "Fim passou", solicitanteId: "uAdm", proximaEm: new Date(`${diaMais(-1)}T00:00:00Z`), fimEm: new Date(`${diaMais(-2)}T00:00:00Z`), itens: { create: [{ empresaId: "e1", descricao: "x" }] } } });
    // Atrasada há 40 dias (o cron falhou): gera um pedido só e pula para depois de hoje
    const atrasada = await prisma.pedidoCompraRecorrencia.create({ data: { empresaId: "e1", nome: "Atrasada", frequencia: "SEMANAL", solicitanteId: "uAdm", proximaEm: new Date(`${diaMais(-40)}T00:00:00Z`), itens: { create: [{ empresaId: "e1", descricao: "Filtro" }] } } });
    process.env.CRON_SECRET = "segredo-teste";
    expect((await chamar("cron/compras-recorrentes", "GET")).status).toBe(401);
    expect((await chamar("cron/compras-recorrentes", "GET", undefined, {}, { authorization: "Bearer errado" })).status).toBe(401);
    const antes = await prisma.pedidoCompraInterno.count();
    const r = await chamar("cron/compras-recorrentes", "GET", undefined, {}, { authorization: "Bearer segredo-teste" });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ ok: true, geradas: 2, erros: [] });
    expect(await prisma.pedidoCompraInterno.count()).toBe(antes + 2);
    const nomes = (await prisma.pedidoCompraInterno.findMany({ where: { criadoEm: { gte: new Date(Date.now() - 60_000) }, recorrenciaId: { not: null } }, include: { recorrencia: true } })).map((p: any) => p.recorrencia.nome);
    expect(nomes).toEqual(expect.arrayContaining(["Gás do mês", "Atrasada"]));
    expect(nomes).not.toContain("Pausada");
    const a = await prisma.pedidoCompraRecorrencia.findUnique({ where: { id: atrasada.id } });
    const prox = a.proximaEm.toISOString().slice(0, 10);
    expect(prox > hoje && prox <= diaMais(7)).toBe(true);
    const gas = await prisma.pedidoCompraRecorrencia.findFirst({ where: { nome: "Gás do mês" } });
    expect(gas.proximaEm.toISOString().slice(0, 10) > hoje).toBe(true);
    const ev = (await prisma.pedidoCompraEvento.findMany({ where: { tipo: "CRIADO", usuarioId: null } })).map((e: any) => e.detalhe);
    expect(ev.some((d: string) => /gerado pelo pedido recorrente/.test(d))).toBe(true);
    // Rodar de novo no mesmo dia não gera nada
    const deNovo = await chamar("cron/compras-recorrentes", "GET", undefined, {}, { authorization: "Bearer segredo-teste" });
    expect(deNovo.json.geradas).toBe(0);
    expect(await prisma.pedidoCompraInterno.count()).toBe(antes + 2);
  });

  it("o cron não gera na empresa com Compras desligado; editar a regra não mexe nos pedidos gerados", async () => {
    await prisma.pedidoCompraRecorrencia.create({ data: { id: "rE2", empresaId: "e2", nome: "Da outra", solicitanteId: "uB", proximaEm: new Date(`${hoje}T00:00:00Z`), itens: { create: [{ empresaId: "e2", descricao: "x" }] } } });
    await prisma.empresaModulo.create({ data: { empresaId: "e2", modulo: "compras", ativo: false } });
    const { esquecerModulos } = await import("@/lib/modulos/servidor");
    esquecerModulos?.();
    const r = await chamar("cron/compras-recorrentes", "GET", undefined, {}, { authorization: "Bearer segredo-teste" });
    expect(r.json.geradas).toBe(0);
    expect(await prisma.pedidoCompraInterno.count({ where: { empresaId: "e2" } })).toBe(0);

    gestor();
    const gas = await prisma.pedidoCompraRecorrencia.findFirst({ where: { nome: "Gás do mês" } });
    const gerados = await prisma.pedidoCompraItem.count({ where: { pedido: { recorrenciaId: gas.id } } });
    const ed = await chamar("compras/recorrentes/[id]", "PUT", regra({ nome: "Gás do mês (novo)", proximaEm: diaMais(10), itens: [{ descricao: "Só um", quantidade: 1 }] }), { id: gas.id });
    expect(ed.status).toBe(200);
    expect(ed.json).toMatchObject({ nome: "Gás do mês (novo)", proximaEm: diaMais(10) });
    expect(ed.json.itens).toHaveLength(1);
    expect(await prisma.pedidoCompraItem.count({ where: { pedido: { recorrenciaId: gas.id } } })).toBe(gerados);
    // Outra empresa (com Compras religado): a regra da e1 não existe para ela
    await prisma.empresaModulo.updateMany({ where: { empresaId: "e2", modulo: "compras" }, data: { ativo: true } });
    esquecerModulos?.();
    como(permissoesTotais(), "uB", "e2", "ADMIN");
    expect((await chamar("compras/recorrentes/[id]", "PUT", regra({ fornecedorId: null, compradorId: null, itens: [{ descricao: "x", quantidade: 1 }] }), { id: gas.id })).status).toBe(404);
    expect((await chamar("compras/recorrentes/[id]/[acao]", "POST", undefined, { id: gas.id, acao: "gerar" })).status).toBe(404);
    expect((await chamar("compras/recorrentes/[id]", "DELETE", undefined, { id: gas.id })).status).toBe(404);
  });

  it("excluir a regra: só Compras › Gerenciar; os pedidos gerados continuam, soltos dela", async () => {
    const gas = await prisma.pedidoCompraRecorrencia.findFirst({ where: { empresaId: "e1", nome: "Gás do mês (novo)" } });
    const gerados = (await prisma.pedidoCompraInterno.findMany({ where: { recorrenciaId: gas.id }, select: { id: true } })).map((p: any) => p.id);
    expect(gerados.length).toBeGreaterThan(0);
    como(montarPermissoes({ compras: ["visualizar"] }), "uTec");
    expect((await chamar("compras/recorrentes/[id]", "DELETE", undefined, { id: gas.id })).status).toBe(403);
    gestor();
    expect((await chamar("compras/recorrentes/[id]", "DELETE", undefined, { id: gas.id })).status).toBe(200);
    expect(await prisma.pedidoCompraRecorrencia.count({ where: { id: gas.id } })).toBe(0);
    expect(await prisma.pedidoCompraRecorrenciaItem.count({ where: { recorrenciaId: gas.id } })).toBe(0);
    expect(await prisma.pedidoCompraInterno.count({ where: { id: { in: gerados }, recorrenciaId: null } })).toBe(gerados.length);
    expect((await chamar("compras/recorrentes/[id]", "DELETE", undefined, { id: gas.id })).status).toBe(404);
  });
});
