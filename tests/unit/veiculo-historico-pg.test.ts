/** O HISTÓRICO DO VEÍCULO com as rotas reais num PostgreSQL real: o rodízio entre pessoas e equipes deixa rastro */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { permissoesTotais, PRESETS, type Permissoes } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL, SCHEMA = `teste_hist_veiculo_${process.pid}`, RAIZ = path.resolve(__dirname, "../..");
const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });
const logar = (empresaId = "e1", permissoes: Permissoes = permissoesTotais(), role = "ADMIN") => { sessao.atual = { user: { id: `g-${empresaId}`, name: "Gestora", email: "g@x.com", empresaId, role, permissoes, tecnicoId: null } }; };
async function chamar(rota: string, metodo: string, params: Record<string, string>, corpo?: unknown, query = "") {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const res: Response = await mod[metodo](new NextRequest(`http://localhost/api/x${query}`, { method: metodo, body: corpo === undefined ? undefined : JSON.stringify(corpo) }), { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const historico = (id: string, query = "") => chamar("veiculos/[id]/historico", "GET", { id }, undefined, query);
const mudancas = async (id: string) => (await historico(id)).json.alteracoes.map((l: any) => [l.usuario, ...l.mudancas]);
const VEICULO = { placa: "ABC1D23", modelo: "Strada", tipo: "CARRO", status: "ATIVO", documentos: [], fotos: [], fotosRotulos: [] };

describe.skipIf(!URL_PG)("Histórico do veículo (PostgreSQL real)", () => {
  let prisma: any;
  beforeAll(async () => {
    const url = `${URL_PG}?schema=${SCHEMA}&connection_limit=5`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], { cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
    process.env.DATABASE_URL = url; (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [{ id: "e1", nome: "Clima", cnpj: "12345678000190", email: "e@x.com" }, { id: "e2", nome: "Outra", cnpj: "98765432000110", email: "o@x.com" }] });
    await prisma.usuario.createMany({ data: [{ id: "g-e1", empresaId: "e1", nome: "Gestora", email: "g1@x.com", senha: "x" }, { id: "g-e2", empresaId: "e2", nome: "Gestor 2", email: "g2@x.com", senha: "x" }] });
    await prisma.tecnico.createMany({ data: [{ id: "gil", empresaId: "e1", nome: "Gil", cpf: "1", telefone: "1" }, { id: "ivo", empresaId: "e1", nome: "Ivo", cpf: "2", telefone: "2" }] });
    await prisma.veiculo.createMany({ data: [{ id: "v1", empresaId: "e1", placa: "ABC1D23", modelo: "Strada", responsavelId: "gil", fotos: [] }, { id: "v2", empresaId: "e1", placa: "DEF4G56", modelo: "Uno", fotos: [] }, { id: "vx", empresaId: "e2", placa: "ABC1D23", modelo: "Outro", fotos: [] }] });
    await prisma.equipe.create({ data: { id: "eq1", empresaId: "e1", nome: "Equipe Norte" } });
    await prisma.checklistTemplate.create({ data: { id: "m1", empresaId: "e1", nome: "Diário" } });
    const c = (id: string, veiculoId: string, colaboradorId: string, hora: string) => ({ id, empresaId: "e1", templateId: "m1", veiculoId, colaboradorId, status: "CONCLUIDO", criadoEm: new Date(`2026-12-17T${hora}:00-03:00`) });
    await prisma.checklistPreenchido.createMany({ data: [c("c1", "v1", "gil", "07:10"), c("c2", "v2", "gil", "13:00"), c("c3", "v1", "ivo", "14:00")] });
    logar();
  }, 180_000);
  afterAll(async () => { await prisma?.$disconnect(); execFileSync("psql", [URL_PG!, "-q", "-c", `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`], { stdio: "pipe" }); });

  it("trocar o responsável e a situação registra quem mudou, o antes e o depois; salvar sem mudar não registra", async () => {
    expect((await chamar("veiculos/[id]", "PUT", { id: "v1" }, { ...VEICULO, responsavelId: "gil" })).status).toBe(200);
    expect(await mudancas("v1")).toEqual([]);
    expect((await chamar("veiculos/[id]", "PUT", { id: "v1" }, { ...VEICULO, responsavelId: "ivo", status: "MANUTENCAO" })).status).toBe(200);
    expect(await mudancas("v1")).toEqual([["Gestora", "Status: Disponível → Em manutenção", "Responsável: Gil → Ivo"]]);
  });
  it("o veículo da equipe entra no histórico dos dois lados", async () => {
    expect((await chamar("equipes/[id]", "PUT", { id: "eq1" }, { nome: "Equipe Norte", veiculoIds: ["v2"] })).status).toBe(200);
    expect(await mudancas("v2")).toEqual([["Gestora", "Equipe: — → Equipe Norte"]]);
  });
  it("inativar aparece no histórico, e o veículo de mesma placa em outra empresa não vaza", async () => {
    expect((await chamar("veiculos/[id]", "DELETE", { id: "v2" }, { motivo: "Vendido" })).status).toBe(200);
    expect((await historico("v2")).json.alteracoes[0]).toMatchObject({ acao: "Inativou o veículo “DEF4G56”" });
    logar("e2");
    expect(await mudancas("vx")).toEqual([]);
    expect((await historico("v1")).status).toBe(404);
    expect((await historico("v1", "?em=2026-12-17T10:00")).status).toBe(404);
    logar();
  });
  it("a multa das 10h é do Gil; a das 16h, do Ivo; data inválida é recusada", async () => {
    const quem = async (hora: string) => (await historico("v1", `?em=2026-12-17T${hora}`)).json.quem;
    expect(await quem("10:00")).toMatchObject({ nome: "Gil", certeza: "uso" });
    expect(await quem("16:00")).toMatchObject({ nome: "Ivo", certeza: "uso" });
    expect((await historico("v1", "?em=ontem")).status).toBe(400);
  });
  it("o perfil técnico não lê o histórico", async () => {
    logar("e1", PRESETS.TECNICO as Permissoes, "TECNICO");
    expect((await historico("v1")).status).toBe(403);
    logar();
  });
});
