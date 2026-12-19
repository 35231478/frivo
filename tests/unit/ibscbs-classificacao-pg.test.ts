/**
 * Reforma tributária — a classificação do IBS/CBS (serviço e padrão da empresa), rotas reais, Prisma real, PostgreSQL real:
 *  - o padrão da empresa (Dados fiscais) só com Financeiro › Fiscal; só códigos oficiais; vazio = sem padrão;
 *    GET conta os serviços ativos com classificação própria; cada empresa vê e grava só o seu;
 *  - o cadastro do serviço grava a classificação própria (e vazio = padrão da empresa); código fora da tabela = 400;
 *    sem Financeiro › Fiscal o campo não muda;
 *  - o apoio da seção fiscal do serviço devolve o padrão da empresa (o que o serviço herda).
 *   PG_TESTE_URL=postgresql://postgres:postgres@localhost:5432/postgres npx vitest run tests/unit/ibscbs-classificacao-pg
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { NextRequest } from "next/server";
import { montarPermissoes, permissoesTotais } from "@/lib/permissoes";

const URL_PG = process.env.PG_TESTE_URL;
const SCHEMA = `teste_ibscbs_cl_${process.pid}`;
const RAIZ = path.resolve(__dirname, "../..");

const sessao = vi.hoisted(() => ({ atual: null as any }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => sessao.atual) }));
vi.setConfig({ testTimeout: 60_000 });

const logar = (empresaId = "e1", permissoes: any = permissoesTotais(), role = "ADMIN") => {
  sessao.atual = { user: { id: empresaId === "e1" ? "uA" : "uB", name: "Ana", email: "ana@x.com", empresaId, role, permissoes, tecnicoId: null } };
};
async function chamar(rota: string, metodo: string, corpo?: unknown, params: Record<string, string> = {}) {
  const mod = await import(/* @vite-ignore */ `@/app/api/${rota}/route`);
  const req = new NextRequest("http://localhost/api/x", { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const res: Response = await mod[metodo](req, { params: Promise.resolve(params) });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const padrao = (corpo?: unknown) => chamar("fiscal/ibscbs-padrao", corpo === undefined ? "GET" : "PUT", corpo);
const editarServico = (id: string, corpo: Record<string, unknown>) => chamar("cadastros/[entidade]/[id]", "PATCH", corpo, { entidade: "servicos", id });

describe.skipIf(!URL_PG)("Classificação do IBS/CBS: padrão da empresa e serviço (PostgreSQL real)", () => {
  let prisma: any;
  const servico = (id: string) => prisma.servico.findUnique({ where: { id }, select: { ibscbsClassTrib: true, ibscbsIndOp: true } });
  const fiscal = (empresaId: string) => prisma.empresaFiscal.findUnique({ where: { empresaId }, select: { ibscbsClassTribPadrao: true, ibscbsIndOpPadrao: true } });

  beforeAll(async () => {
    const url = `${URL_PG}${URL_PG!.includes("?") ? "&" : "?"}schema=${SCHEMA}&connection_limit=10`;
    execFileSync(path.join(RAIZ, "node_modules/.bin/prisma"), ["db", "push", "--skip-generate", "--schema", "prisma/schema.prisma"], {
      cwd: RAIZ, env: { ...process.env, DATABASE_URL: url }, stdio: "pipe",
    });
    process.env.DATABASE_URL = url;
    (globalThis as any).prisma = undefined;
    ({ prisma } = await import("@/lib/prisma"));
    await prisma.empresa.createMany({ data: [
      { id: "e1", nome: "Termo Exemplo", cnpj: "12.345.678/0001-90", email: "e@x.com" },
      { id: "e2", nome: "Outra", cnpj: "98.765.432/0001-10", email: "o@x.com" },
    ] });
    await prisma.usuario.createMany({ data: [
      { id: "uA", empresaId: "e1", nome: "Ana", email: "ana@x.com", senha: "x", role: "ADMIN" },
      { id: "uB", empresaId: "e2", nome: "Bia", email: "bia@x.com", senha: "x", role: "ADMIN" },
    ] });
    await prisma.servico.createMany({ data: [
      { id: "s1", empresaId: "e1", nome: "Limpeza de split", codigo: "LIMP01" },
      { id: "s2", empresaId: "e1", nome: "Instalação", codigo: "INST01" },
      { id: "sB", empresaId: "e2", nome: "Da outra empresa", codigo: "OUTR01", ibscbsClassTrib: "000001" },
    ] });
    logar();
  }, 240_000);

  afterAll(async () => {
    await prisma?.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${SCHEMA}" CASCADE`);
    await prisma?.$disconnect();
  });

  it("quem já usa: sem padrão, nenhum serviço com classificação própria; o apoio do serviço devolve vazio", async () => {
    expect((await padrao()).json).toEqual({
      classTrib: null, indOp: null, servicosComClassificacaoPropria: 0,
      regime: null, destaca: false, aliquotas: { ibsUf: null, ibsMun: null, cbs: null },
    });
    expect((await chamar("fiscal/apoio-servico", "GET")).json.ibscbsPadrao).toEqual({ classTrib: null, indOp: null });
    expect(await fiscal("e1")).toBeNull();
  });

  it("grava o padrão (cria os dados fiscais se não houver) e o serviço passa a herdá-lo", async () => {
    const r = await padrao({ classTrib: "000001", indOp: "050101" });
    expect(r).toMatchObject({ status: 200, json: { classTrib: "000001", indOp: "050101" } });
    expect(await fiscal("e1")).toEqual({ ibscbsClassTribPadrao: "000001", ibscbsIndOpPadrao: "050101" });
    expect((await chamar("fiscal/apoio-servico", "GET")).json.ibscbsPadrao).toEqual({ classTrib: "000001", indOp: "050101" });
    // vazio = sem padrão
    expect((await padrao({ classTrib: "000001", indOp: "" })).json).toMatchObject({ classTrib: "000001", indOp: null });
    expect((await padrao({ classTrib: "000001", indOp: "050101" })).status).toBe(200);
  });

  it("só códigos oficiais da NFS-e; campo estranho = 400; nada muda", async () => {
    for (const corpo of [{ classTrib: "000002", indOp: null }, { classTrib: "000001", indOp: "999999" }, { classTrib: "000001", indOp: null, outro: 1 }, null]) {
      const r = await padrao(corpo);
      expect(r.status).toBe(400);
      expect(r.json.erro).toBeTruthy();
    }
    expect((await padrao({ classTrib: "000002", indOp: null })).json.erro).toMatch(/tabela oficial/);
    expect(await fiscal("e1")).toEqual({ ibscbsClassTribPadrao: "000001", ibscbsIndOpPadrao: "050101" });
  });

  it("só com Financeiro › Fiscal (ler e gravar)", async () => {
    logar("e1", montarPermissoes({ financeiro: ["visualizar"] }), "OPERADOR");
    expect((await padrao()).status).toBe(403);
    expect((await padrao({ classTrib: null, indOp: null })).status).toBe(403);
    // o apoio do cadastro de serviço continua aberto a quem vê serviços (mostra o que o serviço herda)
    expect((await chamar("fiscal/apoio-servico", "GET")).json.ibscbsPadrao.classTrib).toBe("000001");
    logar();
    expect(await fiscal("e1")).toEqual({ ibscbsClassTribPadrao: "000001", ibscbsIndOpPadrao: "050101" });
  });

  it("cadastro do serviço: grava a classificação própria; vazio volta ao padrão; fora da tabela = 400", async () => {
    const outro = "410001";
    const r = await editarServico("s1", { ibscbsClassTrib: outro, ibscbsIndOp: "050102" });
    expect(r.status).toBe(200);
    expect(await servico("s1")).toEqual({ ibscbsClassTrib: outro, ibscbsIndOp: "050102" });
    expect((await padrao()).json.servicosComClassificacaoPropria).toBe(1);
    const ruim = await editarServico("s2", { ibscbsClassTrib: "000002" });
    expect(ruim.status).toBe(400);
    expect(ruim.json.erro).toMatch(/IBS\/CBS/);
    expect(await servico("s2")).toEqual({ ibscbsClassTrib: null, ibscbsIndOp: null });
    expect((await editarServico("s1", { ibscbsClassTrib: "", ibscbsIndOp: "" })).status).toBe(200);
    expect(await servico("s1")).toEqual({ ibscbsClassTrib: null, ibscbsIndOp: null });
    expect((await padrao()).json.servicosComClassificacaoPropria).toBe(0);
  });

  it("cadastro do serviço: sem Financeiro › Fiscal a classificação não muda", async () => {
    logar("e1", montarPermissoes({ cadastros: ["visualizar", "editar"], financeiro: ["visualizar"] }), "OPERADOR");
    const r = await editarServico("s2", { ibscbsClassTrib: "000001" });
    expect(r.status).not.toBe(200);
    logar();
    expect(await servico("s2")).toEqual({ ibscbsClassTrib: null, ibscbsIndOp: null });
  });

  it("multiempresa: cada empresa vê e grava só o seu padrão; a contagem é da empresa da sessão", async () => {
    logar("e2");
    expect((await padrao()).json).toMatchObject({ classTrib: null, indOp: null, servicosComClassificacaoPropria: 1, destaca: false });
    expect((await padrao({ classTrib: "000001", indOp: null })).status).toBe(200);
    expect(await fiscal("e2")).toEqual({ ibscbsClassTribPadrao: "000001", ibscbsIndOpPadrao: null });
    expect((await editarServico("s1", { ibscbsClassTrib: "000001" })).status).toBe(404);
    logar();
    expect(await fiscal("e1")).toEqual({ ibscbsClassTribPadrao: "000001", ibscbsIndOpPadrao: "050101" });
    expect(await servico("s1")).toEqual({ ibscbsClassTrib: null, ibscbsIndOp: null });
  });

  it("alíquotas do IBS e da CBS: gravam em %, com até 4 casas; ausentes não mexem; inválidas = 400", async () => {
    logar();
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { regimeTributario: "LUCRO_PRESUMIDO" } });
    expect((await padrao()).json).toMatchObject({ regime: "LUCRO_PRESUMIDO", destaca: true, aliquotas: { ibsUf: null, ibsMun: null, cbs: null } });
    const r = await padrao({ classTrib: "000001", indOp: "050101", aliquotas: { ibsUf: "0,05", ibsMun: 0.05, cbs: "0.9" } });
    expect(r).toMatchObject({ status: 200, json: { destaca: true, aliquotas: { ibsUf: 0.05, ibsMun: 0.05, cbs: 0.9 } } });
    // sem "aliquotas" no corpo: só a classificação muda
    expect((await padrao({ classTrib: "000001", indOp: null })).json.aliquotas).toEqual({ ibsUf: 0.05, ibsMun: 0.05, cbs: 0.9 });
    // vazio apaga
    expect((await padrao({ classTrib: "000001", indOp: "050101", aliquotas: { ibsUf: "0,05", ibsMun: "0,05", cbs: "" } })).json.aliquotas).toEqual({ ibsUf: 0.05, ibsMun: 0.05, cbs: null });
    for (const cbs of ["-1", "100", "0,00001", "abc"]) {
      const e = await padrao({ classTrib: "000001", indOp: "050101", aliquotas: { ibsUf: "0,05", ibsMun: "0,05", cbs } });
      expect(e.status).toBe(400);
      expect(e.json.erro).toMatch(/Alíquota do IBS\/CBS inválida/);
    }
    expect((await padrao()).json.aliquotas).toEqual({ ibsUf: 0.05, ibsMun: 0.05, cbs: null });
  });

  it("Simples: destaca só com o regime regular; MEI nunca; sem a opção, o servidor não grava alíquota", async () => {
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { regimeTributario: "SIMPLES_NACIONAL", ibscbsRegimeRegular: false } });
    expect((await padrao()).json).toMatchObject({ regime: "SIMPLES_NACIONAL", destaca: false });
    const r = await padrao({ classTrib: "000001", indOp: "050101", aliquotas: { ibsUf: "9", ibsMun: "9", cbs: "9" } });
    expect(r.status).toBe(200);
    expect(await prisma.empresaFiscal.findUnique({ where: { empresaId: "e1" }, select: { ibsAliquotaUf: true, ibsAliquotaMun: true, cbsAliquota: true } }))
      .toEqual(expect.objectContaining({ cbsAliquota: null }));
    expect(r.json.aliquotas).toEqual({ ibsUf: 0.05, ibsMun: 0.05, cbs: null });
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { ibscbsRegimeRegular: true } });
    expect((await padrao()).json).toMatchObject({ destaca: true });
    await prisma.empresaFiscal.update({ where: { empresaId: "e1" }, data: { regimeTributario: "MEI" } });
    expect((await padrao()).json).toMatchObject({ regime: "MEI", destaca: false });
  });

  it("alíquotas: multiempresa e só com Financeiro › Fiscal", async () => {
    logar("e2");
    expect((await padrao()).json.aliquotas).toEqual({ ibsUf: null, ibsMun: null, cbs: null });
    logar("e1", montarPermissoes({ financeiro: ["visualizar"] }), "OPERADOR");
    expect((await padrao({ classTrib: null, indOp: null, aliquotas: { ibsUf: "1", ibsMun: "1", cbs: "1" } })).status).toBe(403);
    logar();
    expect((await padrao()).json.aliquotas).toEqual({ ibsUf: 0.05, ibsMun: 0.05, cbs: null });
  });
});
