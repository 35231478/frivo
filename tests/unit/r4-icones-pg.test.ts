/**
 * R4 (teste de campo 05/12): o ÍCONE do tipo de equipamento pelas rotas de verdade, em PostgreSQL real (dados
 * fictícios, com outra empresa de propósito):
 *  - criar e editar com ícone válido grava; vazio ou null volta ao automático (null); a lista devolve o campo;
 *  - ícone fora do conjunto: 400 com mensagem curta, nada gravado;
 *  - tipo de outra empresa: 404 (o mesmo do inexistente), nada muda lá;
 *  - sem "Configurações › gerenciar": 403;
 *  - o tipo padrão que nasce sob demanda (empresa nova) nasce sem ícone (automático).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/r4-icones-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, montarPermissoes, type Permissoes } from "@/lib/permissoes";
import { iconeDoTipo } from "@/lib/equipamento/icones";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_r4_icones_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const como = (permissoes: Permissoes = permissoesTotais(), empresaId = "e1") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, empresaNome: "Clima Fictício", role: "OPERADOR", permissoes, tecnicoId: null } };
};

async function rota(caminho: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/${caminho}/route`);
  const req = new NextRequest(`https://app.exemplo.com/x${query}`, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe.skipIf(!URL_PG)("ícone do tipo de equipamento (PostgreSQL real)", () => {
  let prisma: any;

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));

    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictício", cnpj: "12.345.678/0001-90", email: "c@x.test" },
      { id: "e2", nome: "Outra Climatização", cnpj: "98.765.432/0001-10", email: "o@x.test" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.test", senha: "x" },
      { id: "uB", empresaId: "e2", nome: "Beto", email: "beto@x.test", senha: "x" },
    ] });
    await prisma.tipoEquipamentoCustom.createMany({ data: [
      { id: "teSplit", empresaId: "e1", nome: "Split Hi-Wall (parede)", chaveEnum: "AR_CONDICIONADO_SPLIT" },
      { id: "teOutra", empresaId: "e2", nome: "Chiller da outra", chaveEnum: "CHILLER", icone: "vrf" },
    ] });
  }, 180_000);

  afterAll(async () => {
    await prisma?.$disconnect();
    execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" });
  });

  it("criar com ícone grava; sem ícone nasce automático (null); a lista devolve o campo", async () => {
    como();
    const comIcone = await rota("api/tipos-equipamento", "POST", { nome: "Cassete 4 vias", icone: "cassete" });
    expect(comIcone.status).toBe(201);
    expect(comIcone.json.icone).toBe("cassete");
    const semIcone = await rota("api/cadastros/[entidade]", "POST", { nome: "Bebedouro" }, { entidade: "tipos-equipamento" });
    expect(semIcone.status).toBe(201);
    expect(semIcone.json.icone).toBeNull();
    const lista = await rota("api/tipos-equipamento", "GET");
    const porId = Object.fromEntries((lista.json as any[]).map((t) => [t.nome, t.icone]));
    expect(porId).toEqual({ "Cassete 4 vias": "cassete", Bebedouro: null, "Split Hi-Wall (parede)": null });
  });

  it("editar: escolher grava; vazio ou null volta ao automático; o ícone que vale segue a regra iconeDoTipo", async () => {
    como();
    const escolher = await rota("api/tipos-equipamento/[id]", "PATCH", { icone: "pisoTeto" }, { id: "teSplit" });
    expect(escolher.status).toBe(200);
    expect(escolher.json.icone).toBe("pisoTeto");
    expect(iconeDoTipo(escolher.json)).toBe("pisoTeto");

    const vazio = await rota("api/tipos-equipamento/[id]", "PATCH", { nome: "Split Hi-Wall (parede)", icone: "" }, { id: "teSplit" });
    expect(vazio.status).toBe(200);
    expect(vazio.json.icone).toBeNull();
    expect(iconeDoTipo(vazio.json)).toBe("hiwall"); // automático pelo tipo base

    await rota("api/tipos-equipamento/[id]", "PATCH", { icone: "duto" }, { id: "teSplit" });
    const nulo = await rota("api/cadastros/[entidade]/[id]", "PATCH", { icone: null }, { entidade: "tipos-equipamento", id: "teSplit" });
    expect(nulo.status).toBe(200);
    expect((await prisma.tipoEquipamentoCustom.findUnique({ where: { id: "teSplit" } })).icone).toBeNull();

    // editar outra coisa não mexe no ícone
    await rota("api/tipos-equipamento/[id]", "PATCH", { icone: "janela" }, { id: "teSplit" });
    await rota("api/tipos-equipamento/[id]", "PATCH", { descricao: "Parede da recepção" }, { id: "teSplit" });
    expect((await prisma.tipoEquipamentoCustom.findUnique({ where: { id: "teSplit" } })).icone).toBe("janela");
  });

  it("ícone fora do conjunto: 400 com mensagem curta, nada gravado (criar e editar)", async () => {
    como();
    const antes = await prisma.tipoEquipamentoCustom.count();
    const criar = await rota("api/tipos-equipamento", "POST", { nome: "Foguete", icone: "foguete" });
    expect(criar.status).toBe(400);
    expect(criar.json.erro).toBe("Ícone inválido. Escolha outro.");
    expect(await prisma.tipoEquipamentoCustom.count()).toBe(antes);

    for (const icone of ["HIWALL", 7, { a: 1 }]) {
      const r = await rota("api/tipos-equipamento/[id]", "PATCH", { icone }, { id: "teSplit" });
      expect(r.status, JSON.stringify(icone)).toBe(400);
      expect(r.json.erro).toBe("Ícone inválido. Escolha outro.");
    }
    expect((await prisma.tipoEquipamentoCustom.findUnique({ where: { id: "teSplit" } })).icone).toBe("janela");
  });

  it("tipo de outra empresa: 404 como o inexistente, e nada muda lá", async () => {
    como();
    const outra = await rota("api/tipos-equipamento/[id]", "PATCH", { icone: "cassete" }, { id: "teOutra" });
    const inexistente = await rota("api/tipos-equipamento/[id]", "PATCH", { icone: "cassete" }, { id: "nao-existe" });
    expect(outra.status).toBe(404);
    expect(inexistente.status).toBe(404);
    expect(outra.json).toEqual(inexistente.json);
    expect((await prisma.tipoEquipamentoCustom.findUnique({ where: { id: "teOutra" } })).icone).toBe("vrf");
    // e a lista da e1 não mostra o da e2
    const lista = await rota("api/tipos-equipamento", "GET");
    expect((lista.json as any[]).some((t) => t.id === "teOutra")).toBe(false);
  });

  it("sem Configurações › gerenciar: 403 e nada gravado", async () => {
    como(montarPermissoes({ configuracoes: ["visualizar"] }));
    const r = await rota("api/tipos-equipamento/[id]", "PATCH", { icone: "cassete" }, { id: "teSplit" });
    expect(r.status).toBe(403);
    expect((await prisma.tipoEquipamentoCustom.findUnique({ where: { id: "teSplit" } })).icone).toBe("janela");
  });

  it("o tipo padrão que nasce sob demanda (empresa nova) nasce sem ícone: automático", async () => {
    const { resolverTipoEquipamentoId } = await import("@/lib/tipo-equipamento");
    const id = await resolverTipoEquipamentoId("e2", "CASSETE");
    const t = await prisma.tipoEquipamentoCustom.findUnique({ where: { id: id! } });
    expect(t).toMatchObject({ chaveEnum: "CASSETE", icone: null });
    expect(iconeDoTipo(t)).toBe("cassete");
  });
});
