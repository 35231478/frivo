/**
 * Biblioteca de climatização: importar pelas rotas reais (Prisma real, PostgreSQL real; schema descartável).
 * Dados fictícios.
 *  - importar cria um formulário novo da empresa, com perguntas, condições, origem e histórico;
 *  - o que já existia não muda; importar de novo cria outra cópia; outra empresa não vê;
 *  - editar a cópia vale só nela, e mudar o modelo não muda a cópia; os 63 modelos importam;
 *  - sem Configurações › Gerenciar, não importa.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/formularios-biblioteca-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";
import { BIBLIOTECA, modeloDaBiblioteca } from "@/lib/formularios/biblioteca";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_form_biblioteca_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (empresaId: string, permissoes: any = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: `u-${empresaId}`, name: "Ana", email: `${empresaId}@ficticio.test`, empresaId, role, permissoes, tecnicoId: null } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json() };
}
const importar = (modelo: string) => chamar("formularios/biblioteca", "POST", {}, { modelo });

describe.skipIf(!URL_PG)("Biblioteca de climatização: importar (PostgreSQL real)", () => {
  let prisma: any;
  const fotografia = async (id: string) => JSON.stringify(await prisma.formularioTemplate.findUnique({ where: { id }, include: { campos: { orderBy: { ordem: "asc" }, include: { condicoes: true } } } }));

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" },
    ] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  let antigo = "", copia = "";

  it("importar cria a cópia da empresa, igual ao modelo, com condições, origem e histórico; o que existia não muda", async () => {
    como("e1");
    antigo = (await chamar("formularios", "POST", {}, { nome: "Checklist da casa", campos: [{ label: "Filtro limpo?", tipo: "SIM_NAO", ordem: 1 }] })).json.id;
    const antes = await fotografia(antigo);

    const m = modeloDaBiblioteca("split/preventiva-mensal")!;
    const r = await importar(m.id);
    expect(r.status).toBe(201);
    copia = r.json.id;
    expect(r.json).toMatchObject({ nome: "Split hi-wall: Preventiva mensal", empresaId: "e1", ativo: true, visibilidade: "PUBLICO", origemBiblioteca: "split/preventiva-mensal@1", origemLegado: null });
    expect(r.json.campos.map((c: any) => [c.ordem, c.label, c.tipo, c.obrigatorio, c.descricao, c.opcoes]))
      .toEqual(m.perguntas.map((p) => [p.ordem, p.label, p.tipo, p.obrigatorio, p.descricao ?? null, p.opcoes ?? null]));
    const rotulo = new Map(r.json.campos.map((c: any) => [c.id, c.label]));
    const doModelo = new Map(m.perguntas.map((p) => [p.chave, p.label]));
    expect(r.json.campos.filter((c: any) => c.condicoes.length).map((c: any) => [c.label, rotulo.get(c.condicoes[0].campoOrigemId), c.condicoes[0].operador, c.condicoes[0].valor]))
      .toEqual(m.perguntas.filter((p) => p.condicao).map((p) => [p.label, doModelo.get(p.condicao!.origem), "IGUAL", p.condicao!.valor]));
    expect(await prisma.formularioHistorico.findMany({ where: { formularioId: copia }, select: { descricao: true } })).toEqual([{ descricao: "importou o formulário da biblioteca" }]);

    expect(await fotografia(antigo)).toBe(antes);
    // aparece na lista de Formulários; outra empresa não vê
    expect((await chamar("formularios", "GET", {})).json.map((f: any) => f.nome)).toEqual(["Checklist da casa", "Split hi-wall: Preventiva mensal"]);
    como("e2");
    expect((await chamar("formularios", "GET", {})).json).toEqual([]);
  });

  it("importar de novo cria outra cópia, com nome próprio, e não mexe na primeira", async () => {
    como("e1");
    const antes = await fotografia(copia);
    const r = await importar("split/preventiva-mensal");
    expect(r.json).toMatchObject({ nome: "Split hi-wall: Preventiva mensal (2)" });
    expect(r.json.id).not.toBe(copia);
    expect(await fotografia(copia)).toBe(antes);
    como("e2"); // o nome da outra empresa não conta
    expect((await importar("split/preventiva-mensal")).json.nome).toBe("Split hi-wall: Preventiva mensal");
  });

  it("editar a cópia vale só nela; mudar o modelo não muda a cópia", async () => {
    como("e1");
    const f = (await chamar("formularios", "GET", {})).json.find((x: any) => x.id === copia);
    const campos = f.campos.map((c: any, i: number) => ({ id: c.id, label: i === 0 ? "Aparelho ligado na chegada" : c.label, descricao: c.descricao, tipo: c.tipo, obrigatorio: c.obrigatorio, ordem: c.ordem, opcoes: c.opcoes,
      ...(c.condicoes[0] && { condicao: { origem: c.condicoes[0].campoOrigemId, operador: c.condicoes[0].operador, valor: c.condicoes[0].valor } }) }));
    const r = await chamar("formularios/[id]", "PUT", { id: copia }, { nome: "Preventiva da casa", campos });
    expect(r.status).toBe(200);
    const editada = (await chamar("formularios", "GET", {})).json.find((x: any) => x.id === copia);
    expect([editada.nome, editada.campos[0].label, editada.campos.length, editada.origemBiblioteca]).toEqual(["Preventiva da casa", "Aparelho ligado na chegada", f.campos.length, "split/preventiva-mensal@1"]);
    expect(modeloDaBiblioteca("split/preventiva-mensal")!.perguntas[0].label).toBe("Equipamento funcionando ao chegar");

    // uma versão nova do modelo: a próxima importação traz o texto novo; as cópias ficam como estavam
    const antes = await fotografia(copia);
    const m = modeloDaBiblioteca("split/preventiva-mensal")!;
    const guardado = { versao: m.versao, label: m.perguntas[1].label };
    m.versao = 2; m.perguntas[1].label = "Texto novo do modelo";
    try {
      const nova = (await importar(m.id)).json;
      expect([nova.origemBiblioteca, nova.campos[1].label]).toEqual(["split/preventiva-mensal@2", "Texto novo do modelo"]);
      expect(await fotografia(copia)).toBe(antes);
    } finally { m.versao = guardado.versao; m.perguntas[1].label = guardado.label; }
  });

  it("sem gerenciar Configurações, modelo que não existe e corpo com campo a mais: recusa e não grava", async () => {
    const total = await prisma.formularioTemplate.count();
    como("e1", { configuracoes: { visualizar: true } }, "TECNICO");
    expect((await importar("split/corretiva")).status).toBe(403);
    como("e1");
    expect((await importar("split/nada")).status).toBe(404);
    expect((await chamar("formularios/biblioteca", "POST", {}, { modelo: "split/corretiva", empresaId: "e2" })).status).toBe(400);
    expect(await prisma.formularioTemplate.count()).toBe(total);
  });

  it("os 63 modelos importam por inteiro", async () => {
    como("e2");
    for (const m of BIBLIOTECA) {
      const r = await importar(m.id);
      expect(r.status, m.id).toBe(201);
      expect(r.json.campos.length, m.id).toBe(m.perguntas.length);
      expect(r.json.campos.filter((c: any) => c.condicoes.length).length, m.id).toBe(m.perguntas.filter((p) => p.condicao).length);
    }
  }, 60_000);
});
