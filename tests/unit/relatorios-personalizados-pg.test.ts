/**
 * Relatório personalizado salvo (lacunas do Conta Azul, 22/12; Relatórios › aba Personalizados).
 *  - regras puras: o endereço salvo (sem a página e o formato; sem o período quando "período atual"), a validação do
 *    endereço (só a tela do relatório de base, nada de outro host) e quem pode alterar;
 *  - rotas com o Prisma num PostgreSQL REAL: criar, listar, renomear, trocar os filtros e excluir, com a permissão do
 *    relatório de base (achado pelo endereço), a empresa de quem pede, nome repetido (trocar os filtros), outra tela e
 *    quem criou.
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/relatorios-personalizados-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, type Permissoes } from "@/lib/permissoes";
import {
  podeAlterarPersonalizado, relatoriosPersonalizaveis, urlDoRelatorio, urlParaSalvar,
} from "@/lib/financeiro/relatorios-personalizados";
import type { GrupoRelatorios } from "@/lib/financeiro/relatorios";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_relpers_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const DRE = "/financeiro/relatorios/dre";
const FLUXO = montarPermissoes({ financeiro: ["visualizar", "fluxoCaixa"] });
const SO_RECEBER = montarPermissoes({ financeiro: ["visualizar", "contasReceber"] });
const logar = (id: string, permissoes: Permissoes | null, role = "OPERADOR", empresaId = "e1") => {
  sessao.atual = { user: { id, name: id, email: `${id}@x.com`, empresaId, role, permissoes } };
};

describe("regras do relatório personalizado", () => {
  it("o endereço salvo: sem a página e o formato; com 'período atual', também sem o período", () => {
    const q = "?ano=2026&centro=c1&pagina=2&formato=xlsx";
    expect(urlParaSalvar(DRE, q, true)).toBe(`${DRE}?centro=c1`);
    expect(urlParaSalvar(DRE, q, false)).toBe(`${DRE}?ano=2026&centro=c1`);
    expect(urlParaSalvar("/financeiro/relatorios/baixas", "?periodo=mes&mes=2026-11&lado=pagar", true)).toBe("/financeiro/relatorios/baixas?periodo=mes&lado=pagar");
    expect(urlParaSalvar("/financeiro/relatorios/margem", "", true)).toBe("/financeiro/relatorios/margem");
  });

  it("o endereço tem de ser da tela do relatório de base: nada de outro caminho nem de outro host", () => {
    const dre = { href: `${DRE}?ano=2026` };
    expect(urlDoRelatorio(`${DRE}?centro=c1`, dre)).toBe(true);
    expect(urlDoRelatorio(DRE, dre)).toBe(true);
    expect(urlDoRelatorio("/financeiro/relatorios/margem", dre)).toBe(false);
    expect(urlDoRelatorio("//evil.example.com/financeiro/relatorios/dre", dre)).toBe(false);
    expect(urlDoRelatorio("https://evil.example.com/financeiro/relatorios/dre", dre)).toBe(false);
    expect(urlDoRelatorio("/\\evil.example.com", dre)).toBe(false);
    expect(urlDoRelatorio(`${DRE}/../../configuracoes`, dre)).toBe(false);
  });

  it("só os relatórios que abrem como tela podem virar personalizados; quem criou e o administrador alteram", () => {
    const g: GrupoRelatorios[] = [{ id: "a", nome: "A", relatorios: [
      { id: "tela", nome: "Tela", descricao: "", href: "/x", modo: "pagina" },
      { id: "imp", nome: "Impressão", descricao: "", href: "/y", modo: "aba" },
    ] }, { id: "b", nome: "B", relatorios: [{ id: "pdf", nome: "PDF", descricao: "", href: "/z", modo: "baixar" }] }];
    expect(relatoriosPersonalizaveis(g).map((x) => [x.id, x.relatorios.map((r) => r.id)])).toEqual([["a", ["tela"]]]);
    expect(podeAlterarPersonalizado({ criadoPorId: "u1" }, { id: "u1" })).toBe(true);
    expect(podeAlterarPersonalizado({ criadoPorId: "u1" }, { id: "u2" })).toBe(false);
    expect(podeAlterarPersonalizado({ criadoPorId: null }, { id: "u2", role: "ADMIN" })).toBe(true);
    expect(podeAlterarPersonalizado({ criadoPorId: null }, { id: "u2" })).toBe(false);
  });
});

describe.skipIf(!URL_PG)("relatório personalizado pelas rotas (PostgreSQL real)", () => {
  let prisma: any;
  let lista: typeof import("@/app/api/financeiro/relatorios/personalizados/route");
  let um: typeof import("@/app/api/financeiro/relatorios/personalizados/[id]/route");
  const req = (metodo: string, corpo?: unknown) =>
    new NextRequest("http://x/api/financeiro/relatorios/personalizados", { method: metodo, ...(corpo ? { body: JSON.stringify(corpo) } : {}) });
  const criar = async (corpo: unknown) => { const r = await lista.POST(req("POST", corpo)); return { status: r.status, corpo: await r.json() }; };
  const listar = async () => (await (await lista.GET()).json()).personalizados as any[];
  const alterar = async (id: string, corpo: unknown) => { const r = await um.PATCH(req("PATCH", corpo), { params: Promise.resolve({ id }) }); return { status: r.status, corpo: await r.json() }; };
  const excluir = async (id: string) => { const r = await um.DELETE(req("DELETE"), { params: Promise.resolve({ id }) }); return { status: r.status, corpo: await r.json() }; };

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    lista = await import("@/app/api/financeiro/relatorios/personalizados/route");
    um = await import("@/app/api/financeiro/relatorios/personalizados/[id]/route");
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Empresa Fictícia", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x" },
      { id: "uB", empresaId: "e1", nome: "Bruno", email: "bruno@x.com", senha: "x" },
      { id: "uC", empresaId: "e1", nome: "Carla", email: "carla@x.com", senha: "x", role: "ADMIN" },
      { id: "uX", empresaId: "e2", nome: "Xavier", email: "x@x.com", senha: "x" },
    ] });
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  let idDre = "";

  it("cria: grava o endereço da tela com os filtros, da empresa e de quem criou; aparece na aba de quem abre o relatório", async () => {
    logar("uA", FLUXO);
    const r = await criar({ nome: "  DRE da obra Centro ", url: `${DRE}?centro=c1`, periodoAtual: true });
    expect(r.status).toBe(201);
    idDre = r.corpo.id;
    expect(await prisma.relatorioPersonalizado.findUnique({ where: { id: idDre }, select: { empresaId: true, criadoPorId: true, nome: true, url: true, periodoAtual: true } }))
      .toEqual({ empresaId: "e1", criadoPorId: "uA", nome: "DRE da obra Centro", url: `${DRE}?centro=c1`, periodoAtual: true });
    const l = await listar();
    expect(l.map((x) => [x.nome, x.relatorioNome, x.grupo, x.criadoPor, x.podeAlterar, x.resumo]))
      .toEqual([["DRE da obra Centro", "DRE Gerencial", "DRE", "Ana", true, "Período: o atual · mais 1 filtro"]]);
    // o relatório de base sai do endereço
    expect(l[0].relatorioId).toBe("dre");
    // Bruno também abre a DRE: vê, mas não altera
    logar("uB", FLUXO);
    expect((await listar()).map((x) => [x.id, x.podeAlterar])).toEqual([[idDre, false]]);
  });

  it("quem não abre o relatório de base: não cria (403) e não vê; outra empresa não vê", async () => {
    logar("uB", SO_RECEBER);
    expect((await criar({ nome: "DRE 2", url: DRE, periodoAtual: true })).status).toBe(403);
    expect(await listar()).toEqual([]);
    logar("uX", FLUXO, "OPERADOR", "e2");
    expect(await listar()).toEqual([]);
    expect((await alterar(idDre, { nome: "Tomado" })).status).toBe(404);
    expect((await excluir(idDre)).status).toBe(404);
  });

  it("endereço de outra tela ou de outro host (400), nome repetido sem diferença de maiúsculas (409), relatório que não é tela (403)", async () => {
    logar("uA", FLUXO);
    // endereço que não é de nenhum relatório do catálogo de quem pede: 403
    expect((await criar({ nome: "Outro", url: "/financeiro/relatorios/nao-existe", periodoAtual: true })).status).toBe(403);
    expect((await criar({ nome: "Outro", url: "https://evil.example.com/financeiro/relatorios/dre", periodoAtual: true })).status).toBe(403);
    expect((await criar({ nome: "Outro", url: "//evil.example.com/financeiro/relatorios/dre", periodoAtual: true })).status).toBe(403);
    // nome repetido, sem diferença de maiúsculas: 409; quem criou pode trocar os filtros (com substituir)
    const rep = await criar({ nome: "dre da obra centro", url: DRE, periodoAtual: true });
    expect([rep.status, rep.corpo.podeSubstituir]).toEqual([409, true]);
    logar("uB", FLUXO);
    const repB = await criar({ nome: "dre da obra centro", url: DRE, periodoAtual: true, substituir: true });
    expect([repB.status, repB.corpo.podeSubstituir]).toEqual([409, false]);
    logar("uA", FLUXO);
    const troca = await criar({ nome: "dre da obra centro", url: `${DRE}?centro=c9`, periodoAtual: false, substituir: true });
    expect([troca.status, troca.corpo.id, troca.corpo.substituido]).toEqual([200, idDre, true]);
    expect(await prisma.relatorioPersonalizado.findUnique({ where: { id: idDre }, select: { nome: true, url: true, periodoAtual: true } }))
      .toEqual({ nome: "DRE da obra Centro", url: `${DRE}?centro=c9`, periodoAtual: false });
    expect((await criar({ nome: "Lançamentos", url: "/financeiro/extrato/imprimir", periodoAtual: true })).status).toBe(403);
    expect((await criar({ nome: "", url: DRE, periodoAtual: true })).status).toBe(400);
    expect(await prisma.relatorioPersonalizado.count()).toBe(1);
  });

  it("renomear e trocar os filtros: quem criou e o administrador; os outros, 403", async () => {
    logar("uB", FLUXO);
    expect((await alterar(idDre, { nome: "Do Bruno" })).status).toBe(403);
    logar("uA", FLUXO);
    expect((await alterar(idDre, { nome: "DRE Centro" })).status).toBe(200);
    expect((await alterar(idDre, { url: `${DRE}?ano=2025&centro=c2`, periodoAtual: false })).status).toBe(200);
    expect((await alterar(idDre, { url: "/financeiro/relatorios/margem" })).status).toBe(400);
    logar("uC", null, "ADMIN");
    expect((await alterar(idDre, { nome: "DRE Centro (adm)" })).status).toBe(200);
    expect(await prisma.relatorioPersonalizado.findUnique({ where: { id: idDre }, select: { nome: true, url: true, periodoAtual: true } }))
      .toEqual({ nome: "DRE Centro (adm)", url: `${DRE}?ano=2025&centro=c2`, periodoAtual: false });
  });

  it("excluir: os outros, 403; quem criou exclui; o relatório de base não muda", async () => {
    logar("uB", FLUXO);
    expect((await excluir(idDre)).status).toBe(403);
    logar("uA", FLUXO);
    expect((await excluir(idDre)).status).toBe(200);
    expect(await prisma.relatorioPersonalizado.count()).toBe(0);
    expect(await listar()).toEqual([]);
  });

  it("o relatório montado: abre com o nome e quem pode alterar, só na empresa dele; salva de novo e é agendável", async () => {
    const { personalizadoAberto } = await import("@/lib/financeiro/relatorios-personalizados-server");
    const { personalizadosAgendaveis } = await import("@/lib/relatorios/agendador-server");
    const montado = "/financeiro/relatorios/consulta?modelo=livre-lancamentos";
    logar("uA", SO_RECEBER);
    const r = await criar({ nome: "A receber por cliente", url: `${montado}&linhas=pessoa&colunas=aberto`, periodoAtual: true });
    expect(r.status).toBe(201);
    const [l] = await listar();
    expect([l.relatorioId, l.href, l.resumo]).toEqual(["livre-lancamentos", `${montado}&linhas=pessoa&colunas=aberto&personalizado=${r.corpo.id}`, "Período: o atual · campos próprios"]);
    // A própria página lista o montado, não só a rota
    const { default: Pagina } = await import("@/app/(dashboard)/financeiro/relatorios/page");
    const tela: any = await Pagina({ searchParams: Promise.resolve({ aba: "personalizados" }) });
    expect(tela.props.personalizados.map((x: any) => x.nome)).toEqual(["A receber por cliente"]);
    const abrir = (id: string, empresaId = "e1", base = "livre-lancamentos", role = "OPERADOR") => personalizadoAberto({ id, empresaId, role }, r.corpo.id, base);
    expect(await abrir("uA")).toEqual({ id: r.corpo.id, nome: "A receber por cliente", periodoAtual: true, podeAlterar: true });
    expect((await abrir("uB"))!.podeAlterar).toBe(false);
    expect(await abrir("uX", "e2")).toBeNull();
    expect(await abrir("uA", "e1", "livre-vendas")).toBeNull();
    expect((await alterar(r.corpo.id, { url: `${montado}&linhas=categoria`, periodoAtual: true })).status).toBe(200);
    const quem = (permissoes: Permissoes) => ({ id: "uA", permissoes, role: "OPERADOR" });
    expect((await personalizadosAgendaveis("e1", quem(SO_RECEBER), () => true)).map((x) => x.nome)).toEqual(["A receber por cliente"]);
    expect(await personalizadosAgendaveis("e1", quem(montarPermissoes({ estoque: ["visualizar"] })), () => true)).toEqual([]);
    expect((await excluir(r.corpo.id)).status).toBe(200);
  });

  it("a barra Editar lê o personalizado: o nome e se pode alterar; de outra empresa ou sem a permissão do relatório, 404", async () => {
    logar("uA", FLUXO);
    const r = await criar({ nome: "DRE da obra", url: `${DRE}?centro=c1`, periodoAtual: false });
    expect(r.status).toBe(201);
    const ler = async () => { const x = await um.GET(req("GET"), { params: Promise.resolve({ id: r.corpo.id }) }); return [x.status, (await x.json()).personalizado]; };
    expect(await ler()).toEqual([200, { id: r.corpo.id, nome: "DRE da obra", periodoAtual: false, podeAlterar: true }]);
    expect((await listar()).find((l) => l.id === r.corpo.id).href).toBe(`${DRE}?centro=c1&personalizado=${r.corpo.id}`);
    logar("uB", FLUXO);
    expect((await ler())[1]).toMatchObject({ podeAlterar: false });
    logar("uB", SO_RECEBER);
    expect(await ler()).toEqual([404, undefined]);
    logar("uX", FLUXO, "OPERADOR", "e2");
    expect(await ler()).toEqual([404, undefined]);
    logar("uA", FLUXO);
    expect((await excluir(r.corpo.id)).status).toBe(200);
  });

  it("sem sessão: 401", async () => {
    sessao.atual = null;
    expect((await lista.GET()).status).toBe(401);
    expect((await criar({ nome: "X", url: DRE, periodoAtual: true })).status).toBe(401);
  });
});
