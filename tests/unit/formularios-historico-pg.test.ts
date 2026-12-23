/**
 * Formulários, passo 4: o histórico de alterações gravado pelas rotas reais (Prisma real, PostgreSQL real; schema
 * descartável). Dados fictícios.
 *  - criar, renomear, mudar perguntas e arquivar geram uma entrada cada, com autor, antes e depois;
 *  - salvar sem mudar nada não gera entrada;
 *  - vincular, alterar e desvincular um tipo de equipamento geram entrada no formulário do vínculo;
 *  - vínculo repetido (409) não grava histórico; outra empresa não lê o histórico.
 *   PG_TESTE_URL="postgresql://postgres@localhost:5432/postgres" npx vitest run tests/unit/formularios-historico-pg --maxWorkers=1
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_form_historico_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");
vi.setConfig({ testTimeout: 60_000 });

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
const como = (empresaId: string, id = `u-${empresaId}`) => {
  sessao.atual = { user: { id, name: "Ana", email: `${id}@ficticio.test`, empresaId, role: "ADMIN", permissoes: permissoesTotais(), tecnicoId: null } };
};

async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null };
}

describe.skipIf(!URL_PG)("Formulários: histórico de alterações pelas rotas (PostgreSQL real)", () => {
  let prisma: any;
  let formId = "";
  const historico = async () => (await chamar("formularios/[id]/alteracoes", "GET", { id: formId })).json as any[];
  const acoes = async () => (await historico()).map((h) => h.acao);

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await Promise.all(["formularios", "formularios/[id]", "formularios/[id]/alteracoes", "tipos-equipamento/[id]/formularios", "tipos-equipamento/[id]/formularios/[mappingId]"]
      .map((r) => import(/* @vite-ignore */ `@/app/api/${r}/route`)));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Clima Fictícia", cnpj: "12.345.678/0001-90", email: "e1@ficticio.test" },
      { id: "e2", nome: "Outra Fictícia", cnpj: "98.765.432/0001-10", email: "e2@ficticio.test" },
    ] });
    await prisma.usuario.create({ data: { id: "u-e1", empresaId: "e1", nome: "Ana Souza", email: "u-e1@ficticio.test", senha: "x" } });
    await prisma.tipoEquipamentoCustom.create({ data: { id: "te1", empresaId: "e1", nome: "Split (fictício)" } });
    await prisma.tipoOs.createMany({ data: [{ id: "to1", empresaId: "e1", nome: "Preventiva" }, { id: "to2", empresaId: "e1", nome: "Corretiva" }] });
  }, 240_000);
  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`).catch(() => {});
    await prisma?.$disconnect();
  });

  it("criar: entrada 'criou o formulário' com o autor e as perguntas", async () => {
    como("e1");
    const r = await chamar("formularios", "POST", {}, { nome: "Corretiva", campos: [
      { label: "Resolvido?", tipo: "SIM_NAO", obrigatorio: true, ordem: 1 },
      { label: "Observações", tipo: "TEXTO_LONGO", obrigatorio: false, ordem: 2 },
    ] });
    expect(r.status).toBe(201);
    formId = r.json.id;
    expect(await historico()).toEqual([expect.objectContaining({
      acao: "criado", descricao: "criou o formulário", autor: "Ana Souza", antes: null,
      depois: ["1. Resolvido? (Sim / Não) *", "2. Observações (Resposta longa)"],
    })]);
  });

  it("renomear e trocar a visibilidade: uma entrada para cada; salvar igual não grava", async () => {
    como("e1");
    expect((await chamar("formularios/[id]", "PUT", { id: formId }, { nome: "Corretiva split", visibilidade: "INTERNO" })).status).toBe(200);
    // as duas entradas da mesma gravação, em qualquer ordem
    expect((await historico()).slice(0, 2).map((h) => [h.acao, h.antes, h.depois])).toEqual(expect.arrayContaining([
      ["visibilidade", "Público", "Interno"], ["nome", "Corretiva", "Corretiva split"],
    ]));
    const antes = (await historico()).length;
    const f = await prisma.formularioTemplate.findUnique({ where: { id: formId }, include: { campos: { orderBy: { ordem: "asc" } } } });
    const campos = f.campos.map((c: any) => ({ id: c.id, label: c.label, tipo: c.tipo, obrigatorio: c.obrigatorio, ordem: c.ordem }));
    expect((await chamar("formularios/[id]", "PUT", { id: formId }, { nome: "Corretiva split", visibilidade: "INTERNO", campos })).status).toBe(200);
    expect((await historico()).length).toBe(antes);
  });

  it("mudar as perguntas: entrada com a lista antes e depois", async () => {
    como("e1");
    const f = await prisma.formularioTemplate.findUnique({ where: { id: formId }, include: { campos: { orderBy: { ordem: "asc" } } } });
    const [c1, c2] = f.campos;
    expect((await chamar("formularios/[id]", "PUT", { id: formId }, { campos: [
      { id: c1.id, label: c1.label, tipo: c1.tipo, obrigatorio: true, ordem: 1 },
      { id: c2.id, label: c2.label, tipo: c2.tipo, obrigatorio: true, ordem: 2 },
    ] })).status).toBe(200);
    expect((await historico())[0]).toMatchObject({
      acao: "perguntas", antes: ["1. Resolvido? (Sim / Não) *", "2. Observações (Resposta longa)"],
      depois: ["1. Resolvido? (Sim / Não) *", "2. Observações (Resposta longa) *"],
    });
  });

  it("vínculo: incluir, alterar e excluir geram entrada; o repetido (409) não", async () => {
    como("e1");
    const r = await chamar("tipos-equipamento/[id]/formularios", "POST", { id: "te1" }, { formularioTemplateId: formId, tipoOsId: "to1" });
    expect(r.status).toBe(201);
    expect((await historico())[0]).toMatchObject({ acao: "vinculo_incluido", descricao: "vinculou o tipo de equipamento Split (fictício)" });
    const n = (await historico()).length;
    expect((await chamar("tipos-equipamento/[id]/formularios", "POST", { id: "te1" }, { formularioTemplateId: formId, tipoOsId: "to1" })).status).toBe(409);
    expect((await historico()).length).toBe(n);
    expect((await chamar("tipos-equipamento/[id]/formularios/[mappingId]", "PUT", { id: "te1", mappingId: r.json.id }, { tipoOsId: "to2", obrigatorioConcluir: true })).status).toBe(200);
    expect((await historico())[0]).toMatchObject({
      acao: "vinculo_alterado",
      antes: expect.arrayContaining(["Tipo de OS: Preventiva", "Obrigatório ao concluir: Não"]),
      depois: expect.arrayContaining(["Tipo de OS: Corretiva", "Obrigatório ao concluir: Sim"]),
    });
    expect((await chamar("tipos-equipamento/[id]/formularios/[mappingId]", "DELETE", { id: "te1", mappingId: r.json.id })).status).toBe(200);
    expect(await acoes()).toEqual(expect.arrayContaining(["vinculo_excluido"]));
    expect((await historico())[0].acao).toBe("vinculo_excluido");
  });

  it("arquivar: entrada; autor de fora da empresa fica sem nome; outra empresa não lê", async () => {
    como("e1", "u-desconhecido");
    expect((await chamar("formularios/[id]", "DELETE", { id: formId })).status).toBe(200);
    expect((await historico())[0]).toMatchObject({ acao: "arquivado", descricao: "arquivou o formulário", autor: null });
    como("e2");
    expect((await chamar("formularios/[id]/alteracoes", "GET", { id: formId })).status).toBe(404);
  });
});
