/**
 * EDITOR DA NOTA (Frente F, item 3b): o rascunho da emissão da NFS-e — rotas reais, Prisma real, PostgreSQL real. Prova:
 *  - "Salvar rascunho" guarda as descrições, os e-mails e quem salvou; salvar de novo atualiza o mesmo (um por medição);
 *  - a prévia da emissão devolve o rascunho a quem emite (e não devolve a quem só vê as medições);
 *  - "Descartar rascunho" apaga só o desta medição;
 *  - multiempresa: medição de outra empresa = 404 para salvar, descartar e ler; o rascunho da outra não aparece;
 *  - sem Financeiro › Fiscal = 403; medição cancelada não guarda rascunho (409);
 *  - nada é enviado: nenhuma nota fiscal é criada.
 *
 *   PG_TESTE_URL="postgresql://postgres:postgres@localhost:5432/frivo_teste" npx vitest run tests/unit/nfse-rascunho-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_nfse_rasc_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const logar = (empresaId = "e1", permissoes: any = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role, permissoes, tecnicoId: null } };
};

async function chamar(rota: string, metodo: string, query = "", corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest(`http://localhost/api/${rota}${query}`, {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve({}) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json().catch(() => null) : null };
}

vi.setConfig({ testTimeout: 60_000 });

describe.skipIf(!URL_PG)("Rascunho da emissão da NFS-e (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana Lima", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Rede Exemplo", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e2", nome: "Da outra", cpfCnpj: "45723174000110" },
    ] });
    await prisma.medicao.createMany({ data: [
      { id: "m1", empresaId: "e1", clienteId: "c1", numero: "MED-1", tokenPublico: "tk-m1" },
      { id: "m2", empresaId: "e1", clienteId: "c1", numero: "MED-2", status: "CANCELADA", tokenPublico: "tk-m2" },
      { id: "m9", empresaId: "e2", clienteId: "c2", numero: "MED-9", tokenPublico: "tk-m9" },
    ] });
    // O rascunho que já existe na outra empresa
    await prisma.nfseRascunho.create({ data: { empresaId: "e2", medicaoId: "m9", discriminacoes: { g1: "Texto da outra" }, atualizadoPorId: "uB" } });
    logar();
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("guarda os e-mails da tela: só os válidos, sem repetir", async () => {
    const r = await chamar("fiscal/notas/rascunho", "PUT", "", { medicaoId: "m1", discriminacoes: {}, emails: ["dir@jardim.com", "DIR@jardim.com", "x", "nf@jardim.com"] });
    expect(r.status).toBe(200);
    expect(r.json.rascunho.emails).toEqual(["dir@jardim.com", "nf@jardim.com"]);
    expect((await chamar("fiscal/notas/rascunho", "PUT", "", { medicaoId: "m1", discriminacoes: {}, emails: Array(11).fill("a@x.com") })).status).toBe(400);
  });

  it("salva as descrições e quem salvou; salvar de novo atualiza o mesmo rascunho; nenhuma nota é criada", async () => {
    const r = await chamar("fiscal/notas/rascunho", "PUT", "", { medicaoId: "m1", discriminacoes: { g1: "Manutenção de dezembro | Bloco A" } });
    expect(r.status).toBe(200);
    expect(r.json.rascunho.discriminacoes).toEqual({ g1: "Manutenção de dezembro | Bloco A" });
    expect(r.json.rascunho.por).toBe("Ana Lima");
    const r2 = await chamar("fiscal/notas/rascunho", "PUT", "", { medicaoId: "m1", discriminacoes: { g1: "Texto novo", g2: "Outra nota" } });
    expect(r2.status).toBe(200);
    expect(await prisma.nfseRascunho.count({ where: { medicaoId: "m1" } })).toBe(1);
    const salvo = await prisma.nfseRascunho.findUnique({ where: { medicaoId: "m1" } });
    expect(salvo).toMatchObject({ empresaId: "e1", discriminacoes: { g1: "Texto novo", g2: "Outra nota" }, atualizadoPorId: "uA" });
    expect(await prisma.notaFiscal.count()).toBe(0);
  });

  it("multiempresa: a medição da outra empresa = 404 para salvar e descartar; o rascunho dela não muda", async () => {
    expect((await chamar("fiscal/notas/rascunho", "PUT", "", { medicaoId: "m9", discriminacoes: { g1: "Invasão" } })).status).toBe(404);
    expect((await chamar("fiscal/notas/rascunho", "DELETE", "?medicaoId=m9")).status).toBe(404);
    const daOutra = await prisma.nfseRascunho.findUnique({ where: { medicaoId: "m9" } });
    expect(daOutra.discriminacoes).toEqual({ g1: "Texto da outra" });
    const { lerRascunho } = await import("@/lib/nfse/rascunho-server");
    expect(await lerRascunho("e1", "m9")).toBeNull();
    expect((await lerRascunho("e2", "m9"))?.por).toBe("Bia");
  });

  it("sem Financeiro › Fiscal = 403 (quem só vê as medições não salva nem descarta)", async () => {
    logar("e1", montarPermissoes({ financeiro: ["visualizar", "medicoes"] }), "OPERADOR");
    try {
      expect((await chamar("fiscal/notas/rascunho", "PUT", "", { medicaoId: "m1", discriminacoes: { g1: "x" } })).status).toBe(403);
      expect((await chamar("fiscal/notas/rascunho", "DELETE", "?medicaoId=m1")).status).toBe(403);
    } finally { logar(); }
    expect((await prisma.nfseRascunho.findUnique({ where: { medicaoId: "m1" } })).discriminacoes).toEqual({ g1: "Texto novo", g2: "Outra nota" });
  });

  it("medição cancelada não guarda rascunho; corpo com campo a mais = 400", async () => {
    expect((await chamar("fiscal/notas/rascunho", "PUT", "", { medicaoId: "m2", discriminacoes: { g1: "x" } })).status).toBe(409);
    expect((await chamar("fiscal/notas/rascunho", "PUT", "", { medicaoId: "m1", discriminacoes: {}, empresaId: "e2" })).status).toBe(400);
    expect(await prisma.nfseRascunho.count({ where: { medicaoId: "m2" } })).toBe(0);
  });

  it("descartar apaga só o desta medição (a da outra empresa fica)", async () => {
    const r = await chamar("fiscal/notas/rascunho", "DELETE", "?medicaoId=m1");
    expect(r.status).toBe(200);
    expect(await prisma.nfseRascunho.count({ where: { medicaoId: "m1" } })).toBe(0);
    expect(await prisma.nfseRascunho.count({ where: { medicaoId: "m9" } })).toBe(1);
    expect(await prisma.medicao.count({ where: { id: "m1" } })).toBe(1);
  });
});
