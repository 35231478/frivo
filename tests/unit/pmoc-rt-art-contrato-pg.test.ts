/**
 * Item 2 (PMOC 12/2026) — RT E ART HERDADOS. Rotas reais, Prisma real, PostgreSQL real (schema descartável). Prova:
 *  - GET /api/pmocs/rt-art-do-contrato: o RT (nome e registro) e a ART do cadastro do contrato; a ART de outro cliente não
 *    vale (fica o número antigo do contrato); 404 sem contrato ou de outra empresa; 403 para quem só vê PMOC;
 *  - POST /api/pmocs com o contrato e sem RT/ART: o plano nasce com os do contrato; o que o pedido traz manda.
 * A tela (o editor) está em pmoc-rt-art-contrato-ui.
 *
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/pmoc-rt-art-contrato-pg
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais, type Acao, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_pmoc_rt_art_contrato_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Gabriela", email: "g@x.exemplo", empresaId, role: "OPERADOR", permissoes, tecnicoId: null } };
};
const so = (m: Record<string, Acao[]>) => como(montarPermissoes(m));

const ROTAS = { heranca: "pmocs/rt-art-do-contrato", planos: "pmocs" } as const;
async function chamar(rota: keyof typeof ROTAS, metodo: string, op: { corpo?: unknown; query?: string } = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${ROTAS[rota]}/route`);
  const req = new NextRequest(`http://localhost/api/x${op.query ? `?${op.query}` : ""}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: op.corpo === undefined ? undefined : JSON.stringify(op.corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({}) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}

describe.skipIf(!URL_PG)("RT e ART herdados do contrato (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    process.env.NEXTAUTH_SECRET ||= "segredo-de-teste-0123456789abcdef";
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(Object.values(ROTAS).map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Ventura Climatização (fictícia)", cnpj: "04.252.011/0001-10", email: "e@x.exemplo" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@x.exemplo" },
    ] });
    await prisma.usuario.createMany({ data: [{ id: "uA", empresaId: "e1", nome: "Gabriela", email: "g@x.exemplo", senha: "x" }, { id: "uB", empresaId: "e2", nome: "Beto", email: "b@x.exemplo", senha: "x" }] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Clínica Boa Saúde (fictícia)", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e1", nome: "Escritório Delta (fictício)", cpfCnpj: "45723174000110" },
    ] });
    await prisma.unidade.createMany({ data: [{ id: "u1", empresaId: "e1", clienteId: "c1", nome: "Sede Centro" }] });
    await prisma.tecnico.createMany({ data: [
      { id: "tRT", empresaId: "e1", nome: "Eng. Paula Rezende (fictícia)", crea: "CREA-GO 000000", cpf: "tRT", telefone: "62900000000", tipo: "RESPONSAVEL_TECNICO" },
      { id: "tOutro", empresaId: "e1", nome: "Eng. Outro (fictício)", crea: "CREA-SP 9", cpf: "tOutro", telefone: "62900000001", tipo: "RESPONSAVEL_TECNICO" },
    ] });
    await prisma.art.createMany({ data: [
      { id: "art1", empresaId: "e1", clienteId: "c1", numero: "ART-0000-FICT" },
      { id: "artOutro", empresaId: "e1", clienteId: "c2", numero: "ART-DE-OUTRO" },
    ] });
    await prisma.contrato.create({ data: {
      id: "k1", empresaId: "e1", clienteId: "c1", numero: "CT-2027-001", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2027-01-01"),
      responsavelTecnicoId: "tRT", artNumero: "ART-0000-FICT", artItens: { create: [{ empresaId: "e1", artId: "art1" }] },
    } });
    await prisma.contrato.create({ data: {
      id: "kTorto", empresaId: "e1", clienteId: "c1", numero: "CT-2027-002", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2027-01-01"),
      artNumero: "ART-LEGADO-2", artItens: { create: [{ empresaId: "e1", artId: "artOutro" }] },
    } });
    await prisma.contrato.create({ data: { id: "kVazio", empresaId: "e1", clienteId: "c1", numero: "CT-2027-003", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2027-01-01") } });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  beforeEach(async () => { await prisma.pmoc.deleteMany({}); como(); });

  it("GET: o RT e a ART do cadastro do contrato", async () => {
    const r = await chamar("heranca", "GET", { query: "contratoId=k1" });
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ clienteId: "c1", responsavelTecnicoId: "tRT", rtNome: "Eng. Paula Rezende (fictícia)", rtCrea: "CREA-GO 000000", artId: "art1", artNumero: "ART-0000-FICT" });
  });

  it("GET: a ART de outro cliente não vale (fica o número antigo); sem nada, tudo null", async () => {
    expect((await chamar("heranca", "GET", { query: "contratoId=kTorto" })).json).toMatchObject({ responsavelTecnicoId: null, artId: null, artNumero: "ART-LEGADO-2" });
    expect((await chamar("heranca", "GET", { query: "contratoId=kVazio" })).json).toEqual({ clienteId: "c1", responsavelTecnicoId: null, rtNome: null, rtCrea: null, artId: null, artNumero: null });
  });

  it("GET: 404 sem contrato ou de outra empresa; 403 para quem só vê PMOC; editar basta", async () => {
    expect((await chamar("heranca", "GET")).status).toBe(404);
    como(permissoesTotais(), "e2");
    expect((await chamar("heranca", "GET", { query: "contratoId=k1" })).status).toBe(404);
    so({ pmoc: ["visualizar"] });
    expect((await chamar("heranca", "GET", { query: "contratoId=k1" })).status).toBe(403);
    so({ pmoc: ["visualizar", "editar"] });
    expect((await chamar("heranca", "GET", { query: "contratoId=k1" })).status).toBe(200);
  });

  const corpo = (extra: Record<string, unknown> = {}) => ({ nome: "PMOC 2027 — Sede", clienteId: "c1", unidadeId: "u1", dataInicio: "2027-01-01", dataExpiracao: "2027-12-31", ...extra });
  const gravado = (id: string) => prisma.pmoc.findUnique({ where: { id }, select: { responsavelTecnicoId: true, rtNome: true, rtCrea: true, artId: true, artNumero: true, contratoId: true } });

  it("POST: o plano ligado ao contrato, sem RT nem ART no pedido, nasce com os do contrato", async () => {
    const r = await chamar("planos", "POST", { corpo: corpo({ contratoId: "k1" }) });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(await gravado(r.json.id)).toEqual({ responsavelTecnicoId: "tRT", rtNome: "Eng. Paula Rezende (fictícia)", rtCrea: "CREA-GO 000000", artId: "art1", artNumero: "ART-0000-FICT", contratoId: "k1" });
  });

  it("POST: o que o pedido traz manda (o RT escolhido fica; a ART que falta vem do contrato)", async () => {
    const r = await chamar("planos", "POST", { corpo: corpo({ contratoId: "k1", responsavelTecnicoId: "tOutro", rtNome: "Eng. Outro (fictício)", rtCrea: "CREA-SP 9" }) });
    expect(await gravado(r.json.id)).toMatchObject({ responsavelTecnicoId: "tOutro", rtNome: "Eng. Outro (fictício)", rtCrea: "CREA-SP 9", artId: "art1" });
    const s = await chamar("planos", "POST", { corpo: corpo({ contratoId: "k1", artNumero: "ART-PROPRIA" }) });
    expect(await gravado(s.json.id)).toMatchObject({ responsavelTecnicoId: "tRT", artId: null, artNumero: "ART-PROPRIA" });
  });

  it("POST: sem contrato, nada é herdado; o contrato de outro cliente é recusado no campo", async () => {
    const r = await chamar("planos", "POST", { corpo: corpo() });
    expect(await gravado(r.json.id)).toEqual({ responsavelTecnicoId: null, rtNome: null, rtCrea: null, artId: null, artNumero: null, contratoId: null });
    await prisma.contrato.create({ data: { id: "kC2", empresaId: "e1", clienteId: "c2", numero: "CT-9", tipo: "MANUTENCAO_PREVENTIVA", dataInicio: new Date("2027-01-01"), responsavelTecnicoId: "tRT" } });
    const x = await chamar("planos", "POST", { corpo: corpo({ contratoId: "kC2" }) });
    expect([x.status, x.json.campos]).toEqual([400, { contratoId: "O contrato não é deste cliente." }]);
  });
});
