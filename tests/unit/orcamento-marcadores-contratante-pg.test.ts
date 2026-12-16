/**
 * ORÇAMENTOS 18e: os MARCADORES (as "Etiquetas" do Field) e o CONTRATANTE do orçamento, pelas rotas reais, com o
 * Prisma real num PostgreSQL real:
 *  - marcar e desmarcar grava a lista inteira e deixa o antes e o depois na linha do tempo;
 *  - o contratante é outro cliente da empresa (nunca o próprio cliente, nunca de outra empresa) e sai com null;
 *  - travas: Orçamentos › Editar, a empresa da sessão; marcador de outra empresa é recusado;
 *  - os chips "Marcadores" e "Contratante" da lista acham exatamente esses orçamentos.
 *   PG_TESTE_URL="postgresql://root@localhost/postgres?host=/var/run/postgresql" npx vitest run tests/unit/orcamento-marcadores-contratante-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, type Permissoes } from "@/lib/permissoes";
import { condicoesChips } from "@/lib/orcamentos/filtros-chips";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_orc_marc_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));

const logar = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1", id = "u1") => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@x.com`, empresaId, role: "OPERADOR", permissoes } };
};
const sem = (...pares: [string, string][]) => {
  const p = permissoesTotais() as any;
  for (const [m, a] of pares) p[m] = { ...p[m], [a]: false };
  return p as Permissoes;
};

async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", {
    method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("Orçamento 18e: marcadores e contratante (PostgreSQL real)", () => {
  let prisma: any;
  const eventos = async (tipo: string) =>
    (await prisma.orcamentoEvento.findMany({ where: { orcamentoId: "o1", tipo }, orderBy: { criadoEm: "asc" } })).map((e: any) => e.detalhe);
  const achados = async (sp: Record<string, string>) =>
    (await prisma.orcamento.findMany({ where: { empresaId: "e1", AND: condicoesChips(sp, new Date()) }, select: { id: true }, orderBy: { id: "asc" } })).map((o: any) => o.id);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["orcamentos/[id]/marcadores", "orcamentos/[id]/contratante"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Teste (fictícia)", cnpj: "12.345.678/0001-90", email: "e@ficticio.test" },
      { id: "e2", nome: "Outra (fictícia)", cnpj: "98.765.432/0001-10", email: "o@ficticio.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "u1", empresaId: "e1", nome: "Ana", email: "a@ficticio.test", senha: "x" },
      { id: "u2", empresaId: "e2", nome: "Beto", email: "b@ficticio.test", senha: "x" },
    ] });
    await prisma.cliente.createMany({ data: [
      { id: "c1", empresaId: "e1", nome: "Condomínio Teste (fictício)", cpfCnpj: "11222333000181" },
      { id: "c2", empresaId: "e1", nome: "Administradora Teste (fictícia)", cpfCnpj: "45997418000153" },
      { id: "cx", empresaId: "e2", nome: "Cliente de outra empresa (fictício)", cpfCnpj: "45723174000110" },
    ] });
    await prisma.osMarcador.createMany({ data: [
      { id: "m1", empresaId: "e1", nome: "Urgente", cor: "#dc2626" },
      { id: "m2", empresaId: "e1", nome: "Garantia", cor: "#2563eb" },
      { id: "m3", empresaId: "e1", nome: "Antigo", cor: "#64748b", ativo: false },
      { id: "mx", empresaId: "e2", nome: "De fora", cor: "#16a34a" },
    ] });
    for (const id of ["o1", "o2"]) {
      await prisma.orcamento.create({ data: { id, empresaId: "e1", codigo: id.toUpperCase(), nome: "Instalação (fictícia)", clienteId: "c1", criadoPorId: "u1", tokenPublico: `tok-${id}` } });
    }
    logar();
  }, 120_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("marcadores: grava a lista inteira, sem repetir, e o antes e o depois vão para a linha do tempo", async () => {
    let r = await chamar("orcamentos/[id]/marcadores", "PUT", { ids: ["m1", "m2", "m1"] }, { id: "o1" });
    expect(r.status).toBe(200);
    expect(r.json.marcadores.map((m: any) => m.nome)).toEqual(["Urgente", "Garantia"]);
    r = await chamar("orcamentos/[id]/marcadores", "PUT", { ids: ["m2"] }, { id: "o1" });
    expect(r.json.marcadores.map((m: any) => m.id)).toEqual(["m2"]);
    // mesma lista de novo: nada muda e nenhum evento a mais
    await chamar("orcamentos/[id]/marcadores", "PUT", { ids: ["m2"] }, { id: "o1" });
    expect(await eventos("MARCADORES")).toEqual(["Nenhum → Urgente, Garantia", "Urgente, Garantia → Garantia"]);
  });

  it("marcadores: recusa o desativado que não estava, o de outra empresa e dados ruins", async () => {
    expect((await chamar("orcamentos/[id]/marcadores", "PUT", { ids: ["m3"] }, { id: "o1" })).status).toBe(400);
    expect((await chamar("orcamentos/[id]/marcadores", "PUT", { ids: ["mx"] }, { id: "o1" })).status).toBe(400);
    expect((await chamar("orcamentos/[id]/marcadores", "PUT", { ids: "m1" }, { id: "o1" })).status).toBe(400);
    expect((await prisma.orcamentoMarcadorVinculo.findMany({ where: { orcamentoId: "o1" } })).map((v: any) => v.marcadorId)).toEqual(["m2"]);
  });

  it("contratante: outro cliente da empresa; o próprio cliente e o de outra empresa são recusados; null tira", async () => {
    expect((await chamar("orcamentos/[id]/contratante", "PUT", { contratanteId: "c1" }, { id: "o1" })).status).toBe(400);
    expect((await chamar("orcamentos/[id]/contratante", "PUT", { contratanteId: "cx" }, { id: "o1" })).status).toBe(400);
    let r = await chamar("orcamentos/[id]/contratante", "PUT", { contratanteId: "c2" }, { id: "o1" });
    expect(r.status).toBe(200);
    expect(r.json.contratante).toEqual({ id: "c2", nome: "Administradora Teste (fictícia)" });
    r = await chamar("orcamentos/[id]/contratante", "PUT", { contratanteId: "c2" }, { id: "o2" });
    r = await chamar("orcamentos/[id]/contratante", "PUT", { contratanteId: null }, { id: "o2" });
    expect(r.json.contratante).toBeNull();
    expect(await eventos("CONTRATANTE")).toEqual(["Nenhum → Administradora Teste (fictícia)"]);
    expect((await prisma.orcamento.findUnique({ where: { id: "o2" } })).contratanteId).toBeNull();
  });

  it("travas: sem Orçamentos › Editar → 403; outra empresa → 404", async () => {
    logar(sem(["orcamentos", "editar"]));
    expect((await chamar("orcamentos/[id]/marcadores", "PUT", { ids: [] }, { id: "o1" })).status).toBe(403);
    expect((await chamar("orcamentos/[id]/contratante", "PUT", { contratanteId: null }, { id: "o1" })).status).toBe(403);
    logar(permissoesTotais(), "e2", "u2");
    expect((await chamar("orcamentos/[id]/marcadores", "PUT", { ids: ["mx"] }, { id: "o1" })).status).toBe(404);
    expect((await chamar("orcamentos/[id]/contratante", "PUT", { contratanteId: "cx" }, { id: "o1" })).status).toBe(404);
    logar();
  });

  it("os chips da lista acham exatamente os orçamentos marcados e os do contratante", async () => {
    expect(await achados({ marcadorId: "m2" })).toEqual(["o1"]);
    expect(await achados({ marcadorId: "m1,m2" })).toEqual(["o1"]);
    expect(await achados({ marcadorId: "m1" })).toEqual([]);
    expect(await achados({ contratanteId: "c2" })).toEqual(["o1"]);
    expect(await achados({ contratanteId: "c2", marcadorId: "m2" })).toEqual(["o1"]);
    expect(await achados({})).toEqual(["o1", "o2"]);
  });
});
