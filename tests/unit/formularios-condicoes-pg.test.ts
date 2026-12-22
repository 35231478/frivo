/**
 * Formulários, passo 3: a condição gravada pelas rotas reais (Prisma real, PostgreSQL real; schema descartável).
 * Dados fictícios.
 *  - criar com uma pergunta nova condicionada a outra nova (a chave liga as duas);
 *  - editar: trocar o operador, a pergunta versionada leva a condição para a versão nova, tirar a condição;
 *  - salvar sem mexer não escreve nada nas condições; outra empresa não vê;
 *  - os tipos novos entram; os do checklist de equipamento, não.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/formularios-condicoes-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_form_condicoes_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (empresaId: string) => { sessao.atual = { user: { id: `u-${empresaId}`, name: "Ana", email: `${empresaId}@ficticio.test`, empresaId, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } }; };

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await (metodo === "GET" ? mod.GET(req) : mod[metodo](req, { params: Promise.resolve(params) }));
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}

describe.skipIf(!URL_PG)("Formulários: condição pelas rotas (PostgreSQL real)", () => {
  let prisma: any;
  const condicoes = async (formularioId: string) => (await prisma.formularioCondicao.findMany({
    where: { campo: { formularioId } }, include: { campo: { select: { label: true, ativo: true } }, campoOrigem: { select: { label: true } } },
  })).map((c: any) => [c.campo.label, c.operador, c.valor, c.campoOrigem.label, c.campo.ativo]);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["formularios", "formularios/[id]"].map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" },
    ] });
  }, 180_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  let formId = "";

  it("criar: a pergunta nova condicionada a outra nova (a chave liga as duas)", async () => {
    como("e1");
    const r = await chamar("formularios", "POST", {}, {
      nome: "Corretiva", campos: [
        { label: "Foi resolvido?", tipo: "SIM_NAO", obrigatorio: true, ordem: 1, chave: "p1" },
        { label: "Por quê?", tipo: "TEXTO_LONGO", obrigatorio: true, ordem: 2, condicao: { origem: "p1", operador: "IGUAL", valor: "Não" } },
        { label: "Telefone do responsável", tipo: "TELEFONE", obrigatorio: false, ordem: 3 },
      ],
    });
    expect(r.status).toBe(201);
    formId = r.json.id;
    expect(await condicoes(formId)).toEqual([["Por quê?", "IGUAL", "Não", "Foi resolvido?", true]]);
    const [c1] = r.json.campos;
    expect(r.json.campos[1].condicoes).toEqual([{ campoOrigemId: c1.id, operador: "IGUAL", valor: "Não" }]);
  });

  it("a lista devolve a condição com o campo; outra empresa não vê o formulário", async () => {
    como("e1");
    const lista = (await chamar("formularios", "GET", {})).json;
    expect(lista[0].campos.map((c: any) => c.condicoes.length)).toEqual([0, 1, 0]);
    como("e2");
    expect((await chamar("formularios", "GET", {})).json).toEqual([]);
    expect((await chamar("formularios/[id]", "PUT", { id: formId }, { nome: "Invadido" })).status).toBe(404);
  });

  it("editar: trocar o operador; salvar sem mexer não escreve nas condições", async () => {
    como("e1");
    const f = await prisma.formularioTemplate.findUnique({ where: { id: formId }, include: { campos: { orderBy: { ordem: "asc" } } } });
    const [c1, c2, c3] = f.campos;
    const base = (cond: unknown) => [
      { id: c1.id, label: c1.label, tipo: c1.tipo, obrigatorio: true, ordem: 1 },
      { id: c2.id, label: c2.label, tipo: c2.tipo, obrigatorio: true, ordem: 2, ...(cond ? { condicao: cond } : {}) },
      { id: c3.id, label: c3.label, tipo: c3.tipo, obrigatorio: false, ordem: 3 },
    ];
    expect((await chamar("formularios/[id]", "PUT", { id: formId }, { campos: base({ origem: c1.id, operador: "DIFERENTE", valor: "Sim" }) })).status).toBe(200);
    expect(await condicoes(formId)).toEqual([["Por quê?", "DIFERENTE", "Sim", "Foi resolvido?", true]]);
    const antes = await prisma.formularioCondicao.findMany({ where: { campo: { formularioId: formId } } });
    expect((await chamar("formularios/[id]", "PUT", { id: formId }, { campos: base({ origem: c1.id, operador: "DIFERENTE", valor: "Sim" }) })).status).toBe(200);
    expect(await prisma.formularioCondicao.findMany({ where: { campo: { formularioId: formId } } })).toEqual(antes); // mesmo id, nada reescrito
    // tirar a condição
    expect((await chamar("formularios/[id]", "PUT", { id: formId }, { campos: base(null) })).status).toBe(200);
    expect(await condicoes(formId)).toEqual([]);
  });

  it("a origem respondida e mudada vira versão nova: a condição passa para a versão nova", async () => {
    como("e1");
    const f = await prisma.formularioTemplate.findUnique({ where: { id: formId }, include: { campos: { orderBy: { ordem: "asc" } } } });
    const [c1, c2, c3] = f.campos;
    // uma resposta na origem (o servidor versiona a pergunta respondida cujo texto muda)
    await prisma.atividadeResposta.create({ data: { atividadeId: await atividade(), campoId: c1.id, formularioId: formId, resposta: "Sim" } });
    const r = await chamar("formularios/[id]", "PUT", { id: formId }, { campos: [
      { id: c1.id, label: "O problema foi resolvido?", tipo: "SIM_NAO", obrigatorio: true, ordem: 1 },
      { id: c2.id, label: c2.label, tipo: c2.tipo, obrigatorio: true, ordem: 2, condicao: { origem: c1.id, operador: "IGUAL", valor: "Não" } },
      { id: c3.id, label: c3.label, tipo: c3.tipo, obrigatorio: false, ordem: 3 },
    ] });
    expect(r.status).toBe(200);
    const novaOrigem = r.json.campos.find((c: any) => c.label === "O problema foi resolvido?");
    expect(novaOrigem.id).not.toBe(c1.id);
    expect(await condicoes(formId)).toEqual([["Por quê?", "IGUAL", "Não", "O problema foi resolvido?", true]]);
  });

  it("os tipos novos entram; os do checklist de equipamento, não", async () => {
    como("e1");
    expect((await chamar("formularios", "POST", {}, { nome: "Tipos", campos: [
      { label: "Hora", tipo: "HORA", ordem: 1 }, { label: "Valor", tipo: "MOEDA", ordem: 2 }, { label: "Fotos", tipo: "MULTIPLAS_IMAGENS", ordem: 3 },
    ] })).status).toBe(201);
    expect((await chamar("formularios", "POST", {}, { nome: "Medição", campos: [{ label: "Pressão", tipo: "MEDICAO", ordem: 1 }] })).status).toBe(400);
  });

  /** Uma atividade mínima para a resposta antiga apontar */
  async function atividade() {
    await prisma.usuario.create({ data: { id: "u-e1", empresaId: "e1", nome: "Ana", email: "e1@ficticio.test", senha: "x" } });
    const cli = await prisma.cliente.create({ data: { empresaId: "e1", nome: "Cliente Fictício", cpfCnpj: "11222333000181" } });
    const os = await prisma.ordemServico.create({ data: { empresaId: "e1", numero: "OS-1", clienteId: cli.id, criadoPorId: "u-e1", descricao: "Visita" } });
    const a = await prisma.atividadeOs.create({ data: { empresaId: "e1", ordemServicoId: os.id, titulo: "Visita" } });
    return a.id;
  }
});
